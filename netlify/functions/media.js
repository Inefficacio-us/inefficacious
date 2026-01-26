const fetch = require('node-fetch');
const multipart = require('parse-multipart-data');

// Verify IndieAuth token (same as micropub.js)
async function verifyToken(token) {
  try {
    const response = await fetch('https://tokens.indieauth.com/token', {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json'
      }
    });

    if (!response.ok) return null;

    const data = await response.json();
    if (data.me !== process.env.INDIE_AUTH_ME) {
      return null;
    }

    return data;
  } catch (error) {
    console.error('Token verification failed:', error);
    return null;
  }
}

// Upload file to GitHub
async function uploadToGitHub(filename, content, contentType) {
  const path = `images/${filename}`;
  const url = `https://api.github.com/repos/${process.env.GITHUB_REPO}/contents/${path}`;

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `token ${process.env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      'Accept': 'application/vnd.github.v3+json'
    },
    body: JSON.stringify({
      message: `Upload media: ${filename}`,
      content: content.toString('base64'),
      branch: 'main'
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`GitHub API error: ${error}`);
  }

  return await response.json();
}

exports.handler = async (event, context) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: 'Method not allowed'
    };
  }

  // Verify authorization
  const authHeader = event.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      statusCode: 401,
      headers,
      body: 'Unauthorized'
    };
  }

  const token = authHeader.substring(7);
  const tokenData = await verifyToken(token);

  if (!tokenData) {
    return {
      statusCode: 403,
      headers,
      body: 'Forbidden'
    };
  }

  try {
    // Parse multipart form data
    const contentType = event.headers['content-type'];
    const boundary = contentType.split('boundary=')[1];
    const parts = multipart.parse(Buffer.from(event.body, 'base64'), boundary);

    if (!parts || parts.length === 0) {
      return {
        statusCode: 400,
        headers,
        body: 'No file uploaded'
      };
    }

    const file = parts[0];
    const filename = `${Date.now()}-${file.filename}`;

    // Upload to GitHub
    await uploadToGitHub(filename, file.data, file.type);

    const baseUrl = process.env.SITE_URL || 'https://inefficacio.us';
    const imageUrl = `${baseUrl}/images/${filename}`;

    return {
      statusCode: 201,
      headers: {
        ...headers,
        'Location': imageUrl
      },
      body: ''
    };
  } catch (error) {
    console.error('Error uploading media:', error);
    return {
      statusCode: 500,
      headers,
      body: `Error: ${error.message}`
    };
  }
};
