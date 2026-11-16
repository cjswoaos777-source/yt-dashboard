import { SITE } from "@/lib/site";
import { getPublishedReports } from "@/lib/reports";
import { getAllNotices, getNoticeBySlug } from "@/lib/notices";

/**
 * RSS 피드 (/rss.xml)
 *
 * [2026-11-16] 새로 더함 (사용자 '추천대로' — 네이버 키우기).
 * 네이버에 들어간 trend 페이지는 9월 전부터 있던 12개뿐이고(11-15 검사), 10월 뒤에 만든 페이지는
 * 하나도 안 들어갔다. 네이버 서치어드바이저는 사이트맵과 함께 RSS 제출로 새 글을 찾는데, trend 에는
 * RSS 가 없었다. 사람이 쓴 글(주간 리포트·공지)만 싣는다. 채널·순위처럼 자동으로 바뀌는 페이지는
 * 사이트맵이 맡는다. 기존 페이지는 바꾸지 않는다(11-13 멈춤 규칙: 새로 더하기는 괜찮음).
 */
export const revalidate = 3600;

function esc(s: string): string {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

/** YYYY-MM-DD → RFC 822 (한국 시간 오전 9시로 둔다) */
function rfc822(d: string): string {
    const t = new Date(`${d}T09:00:00+09:00`);
    return Number.isNaN(t.getTime()) ? new Date().toUTCString() : t.toUTCString();
}

interface Item { title: string; link: string; description: string; date: string; category: string }

export async function GET() {
    const b = SITE.url;
    const items: Item[] = [];

    for (const r of getPublishedReports()) {
        items.push({
            title: r.title,
            link: `${b}/report/${r.slug}`,
            description: r.summary || r.title,
            date: r.date || r.period_end,
            category: "주간 리포트",
        });
    }

    for (const n of getAllNotices().slice(0, 30)) {
        const full = await getNoticeBySlug(n.slug);
        items.push({
            title: n.title,
            link: `${b}/notice/${n.slug}`,
            description: full?.excerpt || n.title,
            date: n.date,
            category: `공지 · ${n.category}`,
        });
    }

    items.sort((x, y) => y.date.localeCompare(x.date));
    const latest = items[0]?.date;

    const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(SITE.name)} - 유튜브 트렌드 리포트·공지</title>
<link>${b}</link>
<description>${esc("유튜브 영상·채널 데이터를 매주 해석한 주간 리포트와 사이트 공지")}</description>
<language>ko</language>
<atom:link href="${b}/rss.xml" rel="self" type="application/rss+xml"/>
${latest ? `<lastBuildDate>${rfc822(latest)}</lastBuildDate>` : ""}
${items
    .map(
        (i) => `<item>
<title>${esc(i.title)}</title>
<link>${i.link}</link>
<guid isPermaLink="true">${i.link}</guid>
<description>${esc(i.description)}</description>
<category>${esc(i.category)}</category>
<pubDate>${rfc822(i.date)}</pubDate>
</item>`,
    )
    .join("\n")}
</channel>
</rss>
`;
    return new Response(body, {
        status: 200,
        headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
        },
    });
}
