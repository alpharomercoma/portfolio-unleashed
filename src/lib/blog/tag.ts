/**
 * Cache tag for every published-blog read (posts, authors, settings). Payload
 * hooks expire it when a post is published, unpublished, edited while live, or
 * deleted, so /blog, the posts, the home page's Writing section, and the
 * sitemap pick the change up on the next request.
 */
export const BLOG_TAG = "blog";
