import { crc32, deflateRawSync } from "node:zlib";

// A Word document, written from its parts: headings, paragraphs, lists,
// links and tables with a header row, which is all a report needs. No field
// codes: Word asks its reader about those on opening a file.

export type Run = string | { bold: string } | { link: string; text?: string };
export type Block = { h: 1 | 2 | 3; text: string } | { p: Run[] } | { list: Run[][] } | { table: { header: string[]; /** in twentieths of a point; all together 9360 */ widths: number[]; rows: Run[][][] } };

/** What XML 1.0 cannot hold is left out. */
// eslint-disable-next-line no-control-regex
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PURPLE = "5B21B6";

const heading = (n: number, size: number, before: number) =>
  `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="100"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
const STYLES = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1, 36, 0)}${heading(2, 28, 360)}${heading(3, 24, 240)}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0B4F9E"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
const NUMBERING = `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="500" w:hanging="280"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

export function docx(title: string, blocks: Block[]): Buffer {
  const links: string[] = [];
  const run = (r: Run): string => {
    if (typeof r === "string") return `<w:r><w:t xml:space="preserve">${esc(r)}</w:t></w:r>`;
    if ("bold" in r) return `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${esc(r.bold)}</w:t></w:r>`;
    // An address comes from a scanned page: only a web address is made a link.
    if (!/^https?:\/\//i.test(r.link)) return run(r.text ?? r.link);
    if (!links.includes(r.link)) links.push(r.link);
    return `<w:hyperlink r:id="link${links.indexOf(r.link) + 1}"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr><w:t xml:space="preserve">${esc(r.text ?? r.link)}</w:t></w:r></w:hyperlink>`;
  };
  const para = (runs: Run[], props = "") => `<w:p>${props && `<w:pPr>${props}</w:pPr>`}${runs.map(run).join("")}</w:p>`;
  const side = (name: string) => `<w:${name} w:val="single" w:sz="4" w:space="0" w:color="767676"/>`;
  const body = blocks
    .map((b) => {
      if ("h" in b) return para([b.text], `<w:pStyle w:val="Heading${b.h}"/>`);
      if ("p" in b) return para(b.p);
      if ("list" in b) return b.list.map((item) => para(item, '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')).join("");
      const { header, widths, rows } = b.table;
      const cell = (n: number, inner: string, fill = "") => `<w:tc><w:tcPr><w:tcW w:w="${widths[n]}" w:type="dxa"/>${fill && `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`}</w:tcPr>${inner}</w:tc>`;
      const close = '<w:spacing w:before="50" w:after="50"/>';
      const top = header.map((h, n) => cell(n, `<w:p><w:pPr>${close}</w:pPr><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t xml:space="preserve">${esc(h)}</w:t></w:r></w:p>`, PURPLE)).join("");
      return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, x) => a + x, 0)}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(side).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0020" w:firstRow="1"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid><w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${top}</w:tr>${rows.map((r) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, n) => cell(n, para(c, close))).join("")}</w:tr>`).join("")}</w:tbl>${para([])}`;
    })
    .join("");
  const part = (name: string, type: string) => `<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-${type}+xml"/>`;
  return zip([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part("word/document.xml", "officedocument.wordprocessingml.document.main")}${part("word/styles.xml", "officedocument.wordprocessingml.styles")}${part("word/numbering.xml", "officedocument.wordprocessingml.numbering")}${part("docProps/core.xml", "package.core-properties")}</Types>`],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="doc" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="core" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml", `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title><dc:language>en-US</dc:language></cp:coreProperties>`],
    ["word/document.xml", `${HEAD}<w:document ${W} xmlns:r="${REL}"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ["word/styles.xml", STYLES],
    ["word/numbering.xml", NUMBERING],
    ["word/_rels/document.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="numbering" Type="${REL}/numbering" Target="numbering.xml"/>${links.map((l, n) => `<Relationship Id="link${n + 1}" Type="${REL}/hyperlink" Target="${esc(l)}" TargetMode="External"/>`).join("")}</Relationships>`],
  ]);
}

function zip(files: [name: string, text: string][]): Buffer {
  const out: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text, "utf8");
    const packed = deflateRawSync(raw);
    // Version 2.0, names in UTF-8, deflated, dated January 1, 1980.
    const facts = Buffer.alloc(26);
    [20, 0x0800, 8, 0, 0x21].forEach((n, i) => facts.writeUInt16LE(n, i * 2));
    facts.writeUInt32LE(crc32(raw), 10);
    facts.writeUInt32LE(packed.length, 14);
    facts.writeUInt32LE(raw.length, 18);
    facts.writeUInt16LE(Buffer.byteLength(name), 22);
    const start = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), facts, Buffer.from(name)]);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(at, 10);
    list.push(Buffer.concat([Buffer.from("PK\x01\x02", "latin1"), Buffer.from([20, 0]), facts, place.subarray(0, 14), Buffer.from(name)]));
    out.push(start, packed);
    at += start.length + packed.length;
  }
  const index = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, index, end]);
}
