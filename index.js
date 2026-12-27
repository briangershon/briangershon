/*
  Generate README.md
  Author: Brian Gershon

  - Add most recent blog entries based on my blog RSS feed
  - Add static content

*/
const fs = require("fs").promises;
const axios = require("axios");
const cheerio = require("cheerio");
const { Octokit, App } = require("octokit");

const RSS_FEED_URL = "https://www.briangershon.com/feed.rss";

async function generateBlog() {
  const response = await axios.get(RSS_FEED_URL);

  const $ = cheerio.load(response.data, {
    xmlMode: true,
  });

  let result = [];

  $("item").each(function (i, elm) {
    const title = $(elm).find("title").text();
    const link = $(elm).find("link").text();
    const description = $(elm).find("description").text();

    result.push(`
  <tr>
    <td width="100%">
      <h3>${title}</h3>
      <p>${description}</p>
      <a href="${link}">Read more...</a>
    </td>
  </tr>
`);
  });

  // return result with last 2 recent blog posts
  return `
## Recent Blog Posts

<table>
${result.slice(-2).reverse().join("")}
  <tr>
    <td width="100%">Read more at <a href="https://www.briangershon.com/blog/">briangershon/blog</a></td>
  </tr>
</table>`;
}

async function generateStatic() {
  return fs.readFile("./readme.static.md", {
    encoding: "utf8",
    flag: "r",
  });
}

async function generateStarterTemplateList() {
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
  const q =
    "topic:starter-template user:briangershon is:public archived:false sort:updated";
  const data = await octokit.rest.search.repos({
    q,
  });

  const totalCount = data.data.total_count;

  const topSix = data.data.items.slice(0, 6);
  const rest = data.data.items.slice(6, totalCount);

  const results = [];
  topSix.forEach((repo) => {
    results.push(
      `<tr>
        <td width="30%">
          <strong><a href="${repo.html_url}">${repo.name}</a></strong>
        </td>
        <td width="70%">${repo.description}</td>
      </tr>`
    );
  });

  return `
## Starter Templates I Built

Find configuration ideas or use as a foundation for your next project. View as a [Github search](https://github.com/search?o=desc&q=topic%3Astarter-template+user%3Abriangershon+is%3Apublic+archived%3Afalse&s=updated&type=Repositories).

<table>
${results.join("\n")}
<tr><td width="30%">&nbsp;</td><td width="70%">${rest.length} more: ${rest.map(
    (r) => {
      return ` <a href="${r.html_url}">${r.name}</a>`;
    }
  )}</td></tr>
</table>
`;
}

async function generateActiveRepos() {
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
  const q = "is:closed is:pr author:briangershon archived:false is:public";
  const data = await octokit.paginate(
    octokit.rest.search.issuesAndPullRequests,
    {
      q,
      order: "desc",
    }
  );

  const repos = new Map();
  for (const pr of data) {
    const url = pr.html_url.split("/pull/")[0];
    if (!repos.has(url)) {
      repos.set(url, { url, id: pr.node_id, count: 0 });
    }
    repos.get(url).count++;
  }

  // Resolve one PR per displayed repository in a single request.
  const summary = Array.from(repos.values()).slice(0, 20);
  let nodes = [];
  if (summary.length) {
    try {
      const result = await octokit.graphql(
        `query ($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on PullRequest { repository { description } }
          }
        }`,
        { ids: summary.map((repo) => repo.id) }
      );
      nodes = result.nodes;
    } catch (error) {
      // A repository may have become inaccessible since the search.
      console.warn("Could not load all repository descriptions:", error.message);
      nodes = error.data?.nodes ?? [];
    }
  }

  const results = summary.map(({ url, count }, index) => {
    const shortName = new URL(url).pathname.slice(1);
    const description = nodes[index]?.repository?.description;
    const text = description
      ? "<br>" +
        description
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
      : "";
    return `<tr>
        <td width="70%">
          <strong>${shortName}</strong>${text}
        </td>
        <td width="30%"><a href="${url}/pulls?q=is%3Apr+is%3Aclosed+author%3Abriangershon">${count} PR${count > 1 ? "s" : ""}</a></td>
      </tr>`;
  });

  return `
## Open-Source Contributions

My most recent code contributions, limited to 20 repositories, or [view all my PRs as a Github search](https://github.com/search?q=is%3Apr+author%3Abriangershon).

<table>
${results.join("\n")}
</table>
`;
}

async function generatePage() {
  // console.log(await generateBlog());
  console.log(await generateActiveRepos());
  console.log(await generateStarterTemplateList());
  console.log(await generateStatic());
}

generatePage().then(() => {
  process.exit();
});
