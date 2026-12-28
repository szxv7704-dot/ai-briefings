// 검색용: 한 달 치 업무동향 txt를 묶어 돌려준다. 예) /api/archive?month=2026-12
// 깃허브에는 브랜치 묶음 파일을 한 번만 요청하고, 결과는 버셀에 잠시 저장해 여러 사람이 함께 쓴다.
const zlib = require("zlib");
const TARBALL = "https://codeload.github.com/szxv7704-dot/ai-briefings/tar.gz/refs/heads/work-trend-log";

function readTar(buf, onFile) {
  let longName = null;
  for (let p = 0; p + 512 <= buf.length; ) {
    const h = buf.subarray(p, p + 512);
    if (h[0] === 0) break;
    const str = (a, b) => h.subarray(a, b).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(str(124, 136).trim(), 8) || 0;
    const type = String.fromCharCode(h[156]);
    const body = buf.subarray(p + 512, p + 512 + size);
    if (type === "x") {
      // 한글처럼 긴 파일 이름은 확장 머리말에 따로 적혀 있다. 레코드 길이는 바이트 기준이다.
      for (let q = 0; q < body.length; ) {
        const sp = body.indexOf(32, q);
        const len = parseInt(body.subarray(q, sp).toString(), 10);
        if (!len) break;
        const rec = body.subarray(sp + 1, q + len - 1).toString("utf8");
        if (rec.startsWith("path=")) longName = rec.slice(5);
        q += len;
      }
    } else if (type === "L") {
      longName = body.toString("utf8").replace(/\0.*$/s, "");
    } else if (type !== "g") {
      const prefix = str(345, 500);
      onFile((longName || (prefix ? prefix + "/" : "") + str(0, 100)).normalize("NFC"), body);
      longName = null;
    }
    p += 512 + Math.ceil(size / 512) * 512;
  }
}

module.exports = async function (req, res) {
  const month = new URL(req.url, "http://x").searchParams.get("month") || "";
  if (!/^\d{4}-\d{2}$/.test(month)) { res.statusCode = 400; res.end("month=YYYY-MM"); return; }
  try {
    const r = await fetch(TARBALL);
    if (!r.ok) throw new Error("GitHub " + r.status);
    const files = {};
    readTar(zlib.gunzipSync(Buffer.from(await r.arrayBuffer())), (name, body) => {
      const m = name.match(/\/briefings\/업무동향_(\d{4}-\d\d-\d\d)\.txt$/);
      if (m && m[1].startsWith(month)) files[m[1]] = body.toString("utf8");
    });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=600, stale-while-revalidate=60");
    res.end(JSON.stringify(files));
  } catch (e) {
    res.statusCode = 502;
    res.setHeader("Cache-Control", "no-store");
    res.end(String(e.message));
  }
};
