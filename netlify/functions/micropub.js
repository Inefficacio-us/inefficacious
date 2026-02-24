const fetch = require('node-fetch');

// Helper to generate random ID
function generateId(length = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// Helper to create slug from title
function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

// Verify IndieAuth token
async function verifyToken(token) {
  try {
    // Send GET request with Authorization header
    const response = await fetch('https://tokens.indieauth.com/token', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json'
      }
    });

    console.log('Token verification response status:', response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Token verification failed:', response.status, errorText);
      return null;
    }

    const data = await response.json();
    console.log('Token data received:', JSON.stringify(data));

    // Normalize URLs for comparison (remove trailing slash)
    const normalizeUrl = (url) => url.replace(/\/$/, '');
    const tokenMe = normalizeUrl(data.me);
    const expectedMe = normalizeUrl(process.env.INDIE_AUTH_ME);

    console.log('Comparing:', tokenMe, 'vs', expectedMe);

    // Verify the token is for your domain
    if (tokenMe !== expectedMe) {
      console.error('Token me mismatch:', tokenMe, 'expected:', expectedMe);
      return null;
    }

    return data;
  } catch (error) {
    console.error('Token verification error:', error);
    return null;
  }
}

// Create content file via GitHub API
async function createFile(filename, content, message) {
  const path = `src/content/${filename}`;
  const url = `https://api.github.com/repos/${process.env.GITHUB_REPO}/contents/${path}`;

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `token ${process.env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      'Accept': 'application/vnd.github.v3+json'
    },
    body: JSON.stringify({
      message,
      content: Buffer.from(content).toString('base64'),
      branch: 'main'
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`GitHub API error: ${error}`);
  }

  return await response.json();
}

// Handle Micropub create request
async function handleCreate(properties) {
  const date = new Date().toISOString();
  let postType, filename, frontmatter, postContent;

  // Determine post type and create appropriate file
  if (properties['bookmark-of'] || properties.url) {
    // Bookmark/Link
    postType = 'link';
    const id = generateId();
    filename = `links/${id}.md`;

    const title = properties.name?.[0] || 'Untitled Link';
    const url = properties['bookmark-of']?.[0] || properties.url?.[0];
    const description = properties.content?.[0] || properties.summary?.[0] || '';
    const tags = ['link', ...(properties.category || [])];

    frontmatter = `---
layout: layout.njk
title: ${title}
date: ${date}
tags:
${tags.map(tag => `    - ${tag}`).join('\n')}
link_url: ${url}
---

${description}`;

  } else if (properties.name) {
    // Article (has title)
    postType = 'article';
    const title = properties.name[0];
    const slug = slugify(title);
    filename = `articles/${slug}.md`;

    const content = properties.content?.[0] || '';
    const tags = ['article', ...(properties.category || [])];

    frontmatter = `---
layout: layout.njk
title: ${title}
date: ${date}
tags:
${tags.map(tag => `    - ${tag}`).join('\n')}
---

${content}`;

  } else {
    // Note (no title)
    postType = 'note';
    const id = generateId();
    filename = `notes/${id}.md`;

    const content = properties.content?.[0] || '';
    const tags = ['note', ...(properties.category || [])];
      // Generate a title from content
    const title = content.substring(0, 50).replace(/\n/g, ' ').trim() + '...';

    frontmatter = `---
layout: layout.njk
title: ${title}
date: ${date}
tags:
${tags.map(tag => `    - ${tag}`).join('\n')}
---

${content}`;
  }

  // Create the file
  const result = await createFile(
    filename,
    frontmatter,
    `Micropub: Create ${postType}`
  );

  // Return the URL of the created post
  const baseUrl = process.env.SITE_URL || 'https://inefficacio.us';
  const postSlug = filename.replace(/^src\/content\//, '').replace(/\.md$/, '');

  return {
    url: `${baseUrl}/${postSlug}/`,
    filename
  };
}

// Main handler
exports.handler = async (event, context) => {
  // Handle CORS
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  // Handle GET request (configuration query)
  if (event.httpMethod === 'GET') {
    const query = event.queryStringParameters?.q;

    if (query === 'config') {
      return {
        statusCode: 200,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          'media-endpoint': `${process.env.URL}/.netlify/functions/media`
        })
      };
    }

    if (query === 'syndicate-to') {
      return {
        statusCode: 200,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          'syndicate-to': []
        })
      };
    }

    return {
      statusCode: 400,
      headers,
      body: 'Invalid query'
    };
  }

  // Handle POST request (create content)
  if (event.httpMethod === 'POST') {
    // Verify authorization
    const authHeader = event.headers.authorization;

    console.log('Received POST request');
    console.log('Authorization header present:', !!authHeader);

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.error('No valid authorization header');
      return {
        statusCode: 401,
        headers,
        body: 'Unauthorized: No token provided'
      };
    }

    const token = authHeader.substring(7);
    console.log('Token extracted, length:', token.length);

    const tokenData = await verifyToken(token);

    if (!tokenData) {
      console.error('Token verification returned null');
      return {
        statusCode: 403,
        headers,
        body: 'Forbidden: Invalid token'
      };
    }

    console.log('Token verified successfully for:', tokenData.me);

    // Parse the request body
    let properties;
    const contentType = event.headers['content-type'] || '';

    if (contentType.includes('application/json')) {
      const body = JSON.parse(event.body);
      properties = body.properties;

      if (body.action === 'delete') {
        return {
          statusCode: 501,
          headers,
          body: 'Delete not implemented'
        };
      }

      if (body.action === 'update') {
        return {
          statusCode: 501,
          headers,
          body: 'Update not implemented'
        };
      }
    } else {
      // Form-encoded
      const params = new URLSearchParams(event.body);
      properties = {};

      for (const [key, value] of params.entries()) {
        if (key.endsWith('[]')) {
          const realKey = key.slice(0, -2);
          properties[realKey] = properties[realKey] || [];
          properties[realKey].push(value);
        } else {
          properties[key] = [value];
        }
      }
    }

    try {
      const result = await handleCreate(properties);

      return {
        statusCode: 201,
        headers: {
          ...headers,
          'Location': result.url
        },
        body: ''
      };
    } catch (error) {
      console.error('Error creating post:', error);
      return {
        statusCode: 500,
        headers,
        body: `Error: ${error.message}`
      };
    }
  }

  return {
    statusCode: 405,
    headers,
    body: 'Method not allowed'
  };
};
