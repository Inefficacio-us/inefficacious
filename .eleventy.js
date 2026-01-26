module.exports = function(eleventyConfig) {
  // Copy static assets
  eleventyConfig.addPassthroughCopy("css");
  eleventyConfig.addPassthroughCopy("images");

  // Add date filter
  eleventyConfig.addFilter("readableDate", dateObj => {
    return new Date(dateObj).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  });

  // Add short date filter (MM/YYYY) for bookmarks
  eleventyConfig.addFilter("shortDate", dateObj => {
    return new Date(dateObj).toLocaleDateString("en-US", {
      year: "numeric",
      month: "2-digit"
    });
  });

  // Add truncate filter
  eleventyConfig.addFilter("truncate", (content, length) => {
    const text = content.replace(/<[^>]*>/g, ''); // Strip HTML
    if (text.length <= length) return text;
    return text.substring(0, length).trim() + '...';
  });

  // Generate random 6-char ID
  eleventyConfig.addFilter("randomId", () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  });

  // Collection for feed (everything except bookmarks)
  eleventyConfig.addCollection("feedItems", function(collectionApi) {
    return collectionApi.getAll()
      .filter(item => item.data.tags && !item.data.tags.includes('bookmark'))
      .sort((a, b) => b.date - a.date);
  });

  // Collection for articles
  eleventyConfig.addCollection("articles", function(collectionApi) {
    return collectionApi.getFilteredByTag("article")
      .sort((a, b) => b.date - a.date);
  });

  // Collection for notes
  eleventyConfig.addCollection("notes", function(collectionApi) {
    return collectionApi.getFilteredByTag("note")
      .sort((a, b) => b.date - a.date);
  });

  // Collection for books
  eleventyConfig.addCollection("books", function(collectionApi) {
    return collectionApi.getFilteredByTag("book")
      .sort((a, b) => b.date - a.date);
  });

  // Collection for bookmarks
  eleventyConfig.addCollection("bookmarks", function(collectionApi) {
    return collectionApi.getFilteredByTag("bookmark")
      .sort((a, b) => b.date - a.date);
  });

  // Collection for indexes
  eleventyConfig.addCollection("indexes", function(collectionApi) {
    return collectionApi.getFilteredByTag("index")
      .sort((a, b) => b.date - a.date);
  });

  // Get all tags with counts (excluding system tags)
  eleventyConfig.addCollection("allTags", function(collectionApi) {
    const systemTags = ['article', 'note', 'book', 'bookmark', 'index'];
    const tagCount = {};

    collectionApi.getAll().forEach(item => {
      if (item.data.tags) {
        item.data.tags.forEach(tag => {
          if (!systemTags.includes(tag)) {
            tagCount[tag] = (tagCount[tag] || 0) + 1;
          }
        });
      }
    });

    return Object.entries(tagCount)
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  });

  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes"
    }
  };
};
