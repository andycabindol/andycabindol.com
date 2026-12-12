const { projectDescription } = require('../_utils/project-seo');
const { isProjectVisible } = require('../_utils/project-visibility');

module.exports = {
  layout: 'layouts/project-redirect.njk',
  pageId: 'project',
  activeNav: 'work',
  eleventyComputed: {
    projectSlug: (data) => data.page.fileSlug,
    layout: (data) => (data.externalUrl ? false : data.layout),
    permalink: (data) => {
      if (data.externalUrl || data.permalink === false) return false;
      if (!isProjectVisible(data)) return false;
      return `/projects/${data.page.fileSlug}/index.html`;
    },
    description: (data) => projectDescription(data),
    seoUrl: (data) => {
      if (data.externalUrl) {
        const path = String(data.externalUrl).startsWith('http')
          ? data.externalUrl
          : `https://andycabindol.com${data.externalUrl}`;
        return path.endsWith('/') ? path : `${path}/`;
      }
      return `https://andycabindol.com/case-studies/${data.page.fileSlug}/`;
    },
  },
};
