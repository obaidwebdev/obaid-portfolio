const sanitizeHtml = require("sanitize-html");
const express = require("express");
const router = express.Router();

const BLOGGER_API = "https://www.googleapis.com/blogger/v3";
const BLOGGER_URL = process.env.BLOGGER_URL;
const API_KEY = process.env.BLOGGER_API_KEY;

let cachedPosts = [];
let cacheTime = 0;
let cachedBlogId = null;

const CACHE_DURATION = 5 * 60 * 1000;

function stripHtml(html = "") {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

function getImage(content = "") {
    const match = content.match(/<img[^>]+src=["']([^"']+)["']/i);
    return match ? match[1] : null;
}

function getExcerpt(content = "", limit = 160) {
    const text = stripHtml(content);

    return text.length > limit
        ? text.substring(0, limit).trim() + "..."
        : text;
}

async function getBloggerPosts() {
    if (!API_KEY || !BLOGGER_URL) {
        throw new Error("Blogger API configuration is missing.");
    }

    if (cachedPosts.length && Date.now() - cacheTime < CACHE_DURATION) {
        return cachedPosts;
    }

    if (!cachedBlogId) {
        const blogResponse = await fetch(
            `${BLOGGER_API}/blogs/byurl?url=${encodeURIComponent(BLOGGER_URL)}&key=${API_KEY}`
        );

        const blogData = await blogResponse.json();

        if (!blogResponse.ok) {
            throw new Error(blogData.error?.message || "Unable to find Blogger blog.");
        }

        cachedBlogId = blogData.id;
    }

    const postsResponse = await fetch(
        `${BLOGGER_API}/blogs/${cachedBlogId}/posts?key=${API_KEY}&maxResults=50&orderBy=published&fetchBodies=true&status=live`
    );

    const postsData = await postsResponse.json();

    if (!postsResponse.ok) {
        throw new Error(postsData.error?.message || "Unable to fetch Blogger posts.");
    }

    cachedPosts = (postsData.items || []).map(post => ({
        id: post.id,
        title: post.title || "Untitled Article",
        content: cleanArticleHtml(post.content || ""),
        excerpt: getExcerpt(post.content || ""),
        image: getImage(post.content || ""),
        url: post.url,
        published: post.published,
        date: post.published
            ? new Date(post.published).toLocaleDateString("en-US", {
                year: "numeric",
                month: "long",
                day: "numeric"
            })
            : "",
        labels: post.labels || []
    }));

    cacheTime = Date.now();

    return cachedPosts;
}


function cleanArticleHtml(html = "") {
    let cleaned = sanitizeHtml(html, {
        allowedTags: [
            "h1", "h2", "h3", "h4", "h5", "h6",
            "p", "br", "hr",
            "strong", "b", "em", "i", "u", "s",
            "ul", "ol", "li",
            "a", "img",
            "blockquote",
            "pre", "code",
            "table", "thead", "tbody", "tr", "th", "td",
            "div", "span",
            "figure", "figcaption",
            "sup", "sub"
        ],

        allowedAttributes: {
            a: ["href", "target", "rel"],
            img: ["src", "alt", "width", "height"],
            "*": ["id"]
        },

        allowedSchemes: ["http", "https", "mailto"],

        transformTags: {
            "a": (tagName, attribs) => {
                let href = attribs.href || "";

                // Blogger / temporary blob links remove
                if (href.startsWith("blob:") || href.startsWith("javascript:")) {
                    href = "#";
                }

                return {
                    tagName: "a",
                    attribs: {
                        href,
                        target: "_blank",
                        rel: "noopener noreferrer"
                    }
                };
            },

            "img": (tagName, attribs) => ({
                tagName: "img",
                attribs: {
                    src: attribs.src || "",
                    alt: attribs.alt || "Article image",
                    loading: "lazy"
                }
            })
        }
    });

    // Remove duplicate article title headings
    cleaned = cleaned.replace(
        /<h1\b[^>]*>[\s\S]*?<\/h1>/i,
        ""
    );

    return cleaned;
}

// All Blogs Page
router.get("/", async (req, res) => {
    try {
        const posts = await getBloggerPosts();

        const categories = [
            ...new Set(posts.flatMap(post => post.labels))
        ];

        const selectedLabel = req.query.label || "";

        const filteredPosts = selectedLabel
            ? posts.filter(post =>
                post.labels.some(label =>
                    label.toLowerCase() === selectedLabel.toLowerCase()
                )
            )
            : posts;

        const featuredPost = filteredPosts[0] || null;
        const latestPosts = filteredPosts.slice(1);

        res.render("blogs", {
            posts: filteredPosts,
            categories,
            selectedLabel,
            featuredPost,
            latestPosts,
            error: null
        });

    } catch (error) {
        console.error("Blogger API Error:", error);

        res.render("blogs", {
            posts: [],
            categories: [],
            selectedLabel: "",
            featuredPost: null,
            latestPosts: [],
            error: "Unable to load articles right now. Please try again later."
        });
    }
});


// Single Blog Article Page
router.get("/:id", async (req, res) => {
    try {
        const posts = await getBloggerPosts();

        const post = posts.find(
            item => String(item.id) === String(req.params.id)
        );

        if (!post) {
            console.log("Requested ID:", req.params.id);
            console.log("Available IDs:", posts.map(p => p.id));

            return res.status(404).render("blog-details", {
                post: null,
                error: "Article not found."
            });
        }

        res.render("blog-details", {
            post,
            error: null
        });

    } catch (error) {
        console.error("Single Blog Error:", error);

        res.status(500).render("blog-details", {
            post: null,
            error: error.message
        });
    }
});

module.exports = router;