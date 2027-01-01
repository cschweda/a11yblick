import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { measureContrast, selectorOf } from "../src/contrast.ts";
import type { ContrastMeasure } from "../src/types.ts";

// Both colours are read from the page as drawn, at every pixel behind the
// words (design §5.9). Until 1.0.112 the text's colour came from the style
// sheet, so text faded by anything else measured as if it were not, and
// fifteen points stood for the whole background. "Pass all" rests on this
// measurement, so a wrong 21:1 here could become a pass.

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
}, 60_000);
afterAll(() => browser.close());

async function measure(body: string, css = ""): Promise<ContrastMeasure | undefined> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1024 } });
  try {
    await page.setContent(`<!doctype html><html lang="en"><style>body{margin:20px;font:16px/24px Arial,sans-serif;color:#000;background:#fff}p{margin:0}${css}</style><body>${body}</body></html>`);
    const before = await page.content();
    const [measured] = await measureContrast(page, [{ nodePath: "it", selector: "#it" }]);
    // The page is left as it was found.
    expect((await page.content()).replaceAll(' style=""', "")).toBe(before.replaceAll(' style=""', ""));
    return measured;
  } finally {
    await page.close();
  }
}
const words = "Plain words to read";

describe("text that something other than its colour fades", () => {
  const faded: [string, string, string, string][] = [
    ["its own opacity", `<p id="it" style="opacity:.4">${words}</p>`, "", "#9"],
    ["the opacity of a box around it", `<div style="opacity:.4"><section><p id="it">${words}</p></section></div>`, "", "#9"],
    ["a filter", `<p id="it" style="filter:opacity(.4)">${words}</p>`, "", "#9"],
    ["a see-through layer in front of it", `<div class="c"><p id="it">${words}</p></div>`, '.c{position:relative}.c::after{content:"";position:absolute;inset:0;background:rgba(255,255,255,.7)}', "#b"],
    ["another paint for its letters", `<p id="it" style="-webkit-text-fill-color:#bbb">${words}</p>`, "", "#b"],
    ["blending with what lies behind", `<p id="it" style="color:#777;mix-blend-mode:soft-light">${words}</p>`, "", "#f"],
    ["its own opacity, in an SVG", `<svg width="400" height="60"><text id="it" x="10" y="35" fill="#000" opacity=".4">${words}</text></svg>`, "", "#9"],
  ];
  it.each(faded)("falls short when it is faded by %s", async (_, body, css, colour) => {
    const m = (await measure(body, css))!;
    expect(m.meets).toBe(false);
    expect(m.ratio).toBeLessThan(3);
    expect(m.text.slice(0, 2)).toBe(colour);
    expect(m.background).toBe("#ffffff");
    expect(m.pixels).toBeGreaterThan(500);
  });

  it("is said to be drawn in another colour than the style sheet gives, and no colour is suggested, which would be faded too", async () => {
    expect(await measure(`<p id="it" style="opacity:.4">${words}</p>`)).toMatchObject({ written: "#000000", suggestion: null });
    const pale = (await measure(`<p id="it" style="color:#bbb">${words}</p>`))!;
    expect(pale.written).toBeUndefined();
    expect(pale.suggestion).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("is measured right when its own colour is see-through", async () => {
    expect(await measure(`<p id="it" style="color:rgba(0,0,0,.4)">${words}</p>`)).toMatchObject({ meets: false, text: "#999999", background: "#ffffff" });
    expect(await measure(`<p id="it" style="color:rgba(0,0,0,.8)">${words}</p>`)).toMatchObject({ meets: true, text: "#333333" });
    // A grey, whose see-through share was once taken off twice: it was read as #969696.
    expect(await measure(`<p id="it" style="color:rgba(90,90,90,.6)">${words}</p>`)).toMatchObject({ meets: false, text: "#9c9c9c" });
    expect(await measure(`<div style="background:#222"><p id="it" style="color:rgba(150,150,150,.5)">${words}</p></div>`)).toMatchObject({ meets: false, text: "#5c5c5c", background: "#222222" });
  });
});

describe("the background, at every pixel behind the words", () => {
  it("includes a narrow band that a few points would miss", async () => {
    const m = (await measure(`<div style="width:600px;background:linear-gradient(90deg,#000 0 9%,#fff 9%)"><p id="it">First words on a black band, and the rest on white, in one line.</p></div>`))!;
    expect(m).toMatchObject({ meets: false, uniform: false, ratio: 1, background: "#000000" });
  });
  it("does not include a picture beside the words", async () => {
    expect(await measure(`<div style="width:600px;background:linear-gradient(90deg,#fff 0 60%,#000 60%)"><p id="it">Short text.</p></div>`)).toMatchObject({ meets: true, uniform: true, ratio: 21, background: "#ffffff" });
  });
  it("does not take a line under a link for background", async () => {
    expect(await measure(`<p style="text-decoration:underline #fd0"><a id="it" href="#a" style="color:#004;text-decoration:underline #fc0 2px">${words}</a></p>`)).toMatchObject({ meets: true, uniform: true, background: "#ffffff" });
  });
  it("is read on every line of a link that wraps, and not between them", async () => {
    const m = (await measure(`<p style="width:160px">Before it <a id="it" href="#a" style="color:#004">a link that wraps over several lines</a> after.</p>`))!;
    expect(m).toMatchObject({ meets: true, uniform: true });
  });
});

describe("what cannot be seen", () => {
  it("is not measured: text cut off by the box around it, behind something, or not shown yet", async () => {
    expect(await measure(`<div style="width:50px;height:30px;overflow:hidden;white-space:nowrap"><span>Long enough to push</span> <a id="it" href="#a">${words}</a></div><script>document.currentScript.remove()</script>`, "div{overflow:clip!important}")).toBeUndefined();
    expect(await measure(`<div style="position:relative"><p id="it">${words}</p><div style="position:absolute;inset:0;background:#123"></div></div>`)).toBeUndefined();
    expect(await measure(`<p id="it" style="opacity:0">${words}</p>`)).toBeUndefined();
  });
  it("is left out when only part of the text is cut off", async () => {
    expect(await measure(`<div style="width:120px;overflow:hidden;white-space:nowrap;background:#fff"><span id="it">${words} and a good many more than fit</span></div>`)).toMatchObject({ meets: true, uniform: true, ratio: 21 });
  });
  it("is told apart from text in the very colour of its background, which fails", async () => {
    expect(await measure(`<p id="it" style="color:#fff">${words}</p>`)).toMatchObject({ meets: false, ratio: 1, text: "#ffffff", background: "#ffffff" });
  });
});

describe("what does not hold still, or does not fit", () => {
  it("is not measured when the picture behind it changes while it is read", async () => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<div id="b" style="width:600px;background:#fff"><p id="it">${words}</p></div>`);
      await page.evaluate(() => {
        let n = 0;
        const turn = () => {
          document.getElementById("b")!.style.background = `linear-gradient(90deg, rgb(${(n += 40) % 256}, 0, 0), #fff)`;
          requestAnimationFrame(turn);
        };
        turn();
      });
      expect(await measureContrast(page, [{ nodePath: "it", selector: "#it" }])).toEqual([]);
    } finally {
      await page.close();
    }
  });
  it("is measured to the end when it is taller than the window", async () => {
    const tall = (last: string) => `<div style="background:linear-gradient(#fff 0 2950px,${last} 2950px)"><p id="it" style="line-height:30px">${Array.from({ length: 100 }, (_, i) => `Line ${i + 1}`).join("<br>")}</p></div>`;
    expect(await measure(tall("#fff"))).toMatchObject({ meets: true, ratio: 21 });
    expect(await measure(tall("#222"))).toMatchObject({ meets: false });
  });
});

describe("a field", () => {
  it.each(["<input id='it' value='Typed words'>", "<select id='it'><option>Chosen words</option></select>", "<textarea id='it'>Typed words</textarea>", "<input id='it' type='submit' value='Send it'>", "<button id='it'>Send it</button>"])("is measured as the browser draws it, and faded: %s", async (field) => {
    const plain = (await measure(field))!;
    expect(plain.meets).toBe(true);
    const pale = (await measure(`<div style="opacity:.3">${field}</div>`))!;
    expect(pale.meets).toBe(false);
  });
});

describe("an element's path", () => {
  it("finds it inside an SVG too", async () => {
    const page = await browser.newPage();
    try {
      await page.setContent("<body><svg width='300' height='60'><g><text y='20'>One</text><text y='40' id='two'>Two</text></g></svg><p>Words</p></body>");
      expect(await page.$eval(selectorOf("/html[1]/body[1]/svg[1]/g[1]/text[2]"), (el) => el.id)).toBe("two");
      expect(selectorOf("/html[1]/body[1]/p[1]")).toBe("xpath=/html[1]/body[1]/p[1]");
      expect(await measureContrast(page, [{ nodePath: "two", selector: selectorOf("/html[1]/body[1]/svg[1]/g[1]/text[2]") }])).toMatchObject([{ meets: true, ratio: 21 }]);
      // The small labels of a chart's axis: the whole place of the words is painted, with no gaps between the letters.
      await page.setContent(`<body style="background:#fff"><svg width="500" height="300">${[80, 70, 60, 50, 40, 30, 20, 10, 0].map((n, i) => `<text id="t${i}" x="50" y="${14 + i * 30.25}" text-anchor="end" font-size="11" style="fill:#666">${n},000</text>`).join("")}<g transform="rotate(-30 200 200)" opacity=".4"><text x="200" y="200">Turned <tspan id="in">and faded</tspan></text></g></svg></body>`);
      const labels = await measureContrast(page, Array.from({ length: 9 }, (_, i) => ({ nodePath: `t${i}`, selector: `#t${i}` })));
      expect(labels.map((m) => `${m.text} ${m.background} ${m.ratio}`)).toEqual(Array(9).fill("#666666 #ffffff 5.74"));
      expect(await measureContrast(page, [{ nodePath: "in", selector: "#in" }])).toMatchObject([{ meets: false, background: "#ffffff", text: expect.stringMatching(/^#9[89a-d]/) }]);
    } finally {
      await page.close();
    }
  });
});

describe("what is drawn round the letters, or over their edge", () => {
  const of = async (html: string, selector = "#t") => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<body style="margin:20px;background:#fff;font:20px Arial">${html}</body>`);
      return (await measureContrast(page, [{ nodePath: "t", selector }]))[0];
    } finally {
      await page.close();
    }
  };
  const label = (rest: string, more = "") => `<svg width="300" height="120"><rect width="300" height="120" fill="#a7c6c8"/><g stroke-width="3" style="paint-order:stroke"><text id="t" x="40" y="50" font-size="12" ${rest}>Jefferson</text>${more}</g></svg>`;

  it("measures a label with an outline against what is behind it, and against the outline", async () => {
    expect(await of(label('stroke="#fff"'))).toMatchObject({ text: "#000000", background: "#a7c6c8", ratio: 11.55, meets: true });
    expect(await of(label('stroke="#333"'))).toMatchObject({ background: "#333333", meets: false });
  });
  it("leaves out the thin edge of a neighbour's outline, wherever it falls", async () => {
    // Every quarter pixel: where the edge falls among the pixels depends on the fonts of the machine.
    for (let y = 36; y <= 39; y += 0.25) {
      const measured = await of(label('stroke="#fff"', `<text x="42" y="${y}" font-size="12" stroke="#fff">Washington</text>`));
      expect(measured, String(y)).toMatchObject({ meets: true, uniform: true });
      // What is left of an edge is under a twentieth, and only ever against the text.
      expect(measured!.ratio, String(y)).toBeGreaterThan(10.9);
      expect(measured!.ratio, String(y)).toBeLessThanOrEqual(11.55);
    }
  }, 60_000);
  // Linux smooths letters in red, green and blue apart: the edge of a label in front can cover the red of a pixel only.
  const red = (width: number) => `<div style="position:relative;width:300px"><p id="it">${words}</p><div style="position:absolute;top:0;bottom:0;left:0;width:20px;background:#fff"></div><div style="position:absolute;top:0;bottom:0;left:20px;width:${width}px;background:#f00;mix-blend-mode:lighten"></div></div>`;
  it("leaves out an edge that covers one of red, green and blue", async () => {
    expect(await measure(red(1))).toMatchObject({ text: "#000000", background: "#ffffff", ratio: 21, meets: true, uniform: true });
  });
  it("counts a layer that changes one of red, green and blue further in than an edge", async () => {
    expect(await measure(red(40))).toMatchObject({ text: "#ff0000", meets: false });
  });
  it("never says that a text which fades out within a short way measured well enough", async () => {
    for (const way of [8, 16, 30, 60, 120]) {
      const measured = await of(`<div style="position:relative;width:200px"><p id="t" style="margin:0">Some words here to read</p><div style="position:absolute;inset:0;background:linear-gradient(90deg,#fff0 60px,#fff ${60 + way}px)"></div></div>`);
      expect(measured ? measured.meets && measured.uniform : false, `${way} pixels`).toBe(false);
    }
  });
  it("counts a layer that lies over some of the words", async () => {
    expect(await of('<div style="position:relative;width:200px"><p id="t" style="margin:0">Some words here</p><div style="position:absolute;left:0;top:0;width:60px;height:30px;background:#ffffffb0"></div></div>')).toMatchObject({ meets: false });
    expect(await of('<div style="position:relative;width:200px"><p id="t" style="margin:0;line-height:60px">Some words here</p><div style="position:absolute;inset:0;background:linear-gradient(#fff0,#fff)"></div></div>')).toMatchObject({ meets: false });
  });
  it("compares the letters with their shadow, whose soft edge is not their color", async () => {
    expect(await of('<p id="t" style="text-shadow:0 0 6px #fff;background:#a7c6c8">Glowing</p>')).toMatchObject({ text: "#000000", background: "#a7c6c8", ratio: 11.55, uniform: true });
    expect(await of('<p id="t" style="color:#fff;text-shadow:0 0 6px rgb(238,238,238), 1px 1px 0 rgba(0,0,0,.9);background:#000">Lost in its glow</p>')).toMatchObject({ background: "#eeeeee", meets: false });
    expect(await of('<p id="t" style="-webkit-text-stroke:2px #222">Outlined</p>')).toMatchObject({ background: "#222222", meets: false });
  });
});

describe("a page that means harm", () => {
  it("cannot keep the scanner busy with thousands of shadows, or past the time allowed", async () => {
    const page = await browser.newPage();
    try {
      const shadows = Array.from({ length: 20_000 }, (_, i) => `0 0 0 rgb(${i % 256},${(i >> 8) % 256},9)`).join();
      await page.setContent(`<body><p id="many" style="text-shadow:${shadows}">Words</p><div id="long" style="width:1200px;background:linear-gradient(90deg,#fff,#aaf)">${"words in many colors ".repeat(900)}</div><p id="fine">Words</p></body>`);
      const at = (id: string) => ({ nodePath: id, selector: `#${id}` });
      expect((await measureContrast(page, [at("many"), at("fine")])).map((m) => m.nodePath)).toEqual(["fine"]);
      const started = performance.now();
      expect(await measureContrast(page, [at("long")], 60)).toEqual([]);
      expect(performance.now() - started).toBeLessThan(3000);
      // Left as it was found.
      expect(await page.$eval("#long", (el) => el.getAttribute("style"))).toBe("width:1200px;background:linear-gradient(90deg,#fff,#aaf)");
    } finally {
      await page.close();
    }
  });
});

describe("a page whose security policy forbids style attributes", () => {
  it("has its text back afterwards, and a style the policy refused stays refused", async () => {
    const server = createServer((request, response) => {
      const css = request.url === "/s.css";
      response.writeHead(200, { "content-type": css ? "text/css" : "text/html", "content-security-policy": "default-src 'self'" });
      response.end(css ? ".g{background:linear-gradient(90deg,#fff,#ddd)}" : '<!doctype html><link rel="stylesheet" href="/s.css"><div class="g"><p id="it">Plain words to read</p><p id="refused" style="color: red">More words to read</p></div>');
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const page = await browser.newPage();
    try {
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      // As a script of the page's own does it, which the policy allows.
      await page.evaluate(() => void ((document.getElementById("it") as HTMLElement).style.color = "rgb(0, 0, 200)"));
      const colours = () => page.evaluate(() => ["it", "refused"].map((id) => getComputedStyle(document.getElementById(id)!).color));
      const before = [await colours(), await page.content()];
      expect(before[0]).toEqual(["rgb(0, 0, 200)", "rgb(0, 0, 0)"]);
      expect(await measureContrast(page, ["it", "refused"].map((id) => ({ nodePath: id, selector: `#${id}` })))).toHaveLength(2);
      expect([await colours(), await page.content()]).toEqual(before);
    } finally {
      await page.close();
      await new Promise((done) => server.close(done));
    }
  });
});
