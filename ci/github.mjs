// GitHub's API, for run.mjs.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One request. A connection that was dropped (GitHub closes one that has been
 * idle, as during a long comparison) is tried again; an answer GitHub did
 * give, or a new comment that may have arrived, is not.
 */
export async function github(path, options = {}, env = process.env, pause = 1000) {
  const tries = options.method === "POST" ? 1 : 4;
  for (let turn = 1; ; turn++) {
    let answer;
    try {
      answer = await fetch(`${env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${env.GITHUB_REPOSITORY}${path}`, {
        ...options,
        headers: { accept: "application/vnd.github+json", authorization: `Bearer ${env.CI_TOKEN}`, "content-type": "application/json" },
      });
    } catch (error) {
      if (turn < tries) {
        await sleep(pause * turn);
        continue;
      }
      throw new Error(`GitHub could not be reached: ${error.cause?.code ?? error.message}`);
    }
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${path.split("?")[0]}`);
    return answer.json();
  }
}
