import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { fmtKr } from "@/lib/ideas";
import { getShopping, type ShopVideo as V } from "@/lib/shopping";
import { MetricsDisclosure } from "@/components/legal";
import { SITE } from "@/lib/site";
import "./shopping.css";

/*
 * [2026-12-09] 쿠팡 쇼핑 영상 순위 — 사용자 '이대로 정식 페이지 만들어줘' (시안 src/app/preview/shopping, 로컬 전용).
 * 모양은 /dashboard(지금 뜨는 영상)의 부품을 그대로 쓴다: vh-rhead · vh-card vh-rfilters · vh-chip · vh-rlist/vh-rrow.
 * 한 페이지만 둔다(영상·채널·품목별 페이지는 만들지 않는다 — 9월 스팸 판정 원인 추정 구조, 11-18 결정).
 * 보기·기간·형식·품목은 ?v=·?w=·?f=·?cat= 이고 canonical 은 /shopping. 데이터는 lib/shopping.ts.
 */
export const dynamic = "force-dynamic";

const DESCRIPTION =
    "쿠팡 파트너스로 상품을 소개한 유튜브 영상 중 조회수가 높은 영상, 작은 채널에서 터진 영상, 지금 뜨는 품목을 2시간마다 모아요. " +
    "쇼츠·롱폼, 이번 주·이번 달, 주방·수납·육아 같은 품목별로 볼 수 있어요.";

export const metadata: Metadata = {
    title: "쿠팡 쇼핑 영상 순위 — 유튜브 쿠팡 파트너스 인기 영상·뜨는 품목",
    description: DESCRIPTION,
    alternates: { canonical: "/shopping" },
    openGraph: {
        title: "쿠팡 쇼핑 영상 순위 | Viral Hunter",
        description: DESCRIPTION,
        url: `${SITE.url}/shopping`,
        type: "website",
    },
};

const plain = (t: string) => t.replace(/\s*#\S+/g, "").trim() || t;
const watch = (v: V) => (v.s ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`);
const ago = (d: number) => (d < 1 ? "오늘" : `${Math.floor(d)}일 전`);

function q(base: Record<string, string>, patch: Record<string, string | null>) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return `/shopping${s ? `?${s}` : ""}`;
}

const Check = () => (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="vh-chip-check" aria-hidden="true">
        <path d="M1.5 5.5L3.5 7.5L8.5 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

/** /dashboard 의 칩과 같은 모양 (거기는 button, 여기는 주소가 바뀌는 링크) */
function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
    return (
        // 필터 조합 주소는 검색 로봇이 따라가지 않게 한다 (canonical 은 /shopping 하나, 로봇 계산 시간도 아낌)
        <Link href={href} scroll={false} rel="nofollow" className="vh-chip" aria-pressed={on} aria-current={on ? "true" : undefined}>
            {on && <Check />}
            {children}
        </Link>
    );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="vh-filter-row">
            <span>{label}</span>
            <div className="vh-chips">{children}</div>
        </div>
    );
}

/** /dashboard 의 순위 줄과 같은 모양 */
function Row({ v, rank, mvLabel, mv, total }: { v: V; rank: number; mvLabel: string; mv: string; total: string }) {
    return (
        <a href={watch(v)} target="_blank" rel="noopener noreferrer" className="vh-rrow" data-top={rank <= 3 ? "" : undefined}>
            <span className="vh-th">
                <Image src={`https://img.youtube.com/vi/${v.id}/mqdefault.jpg`} alt={plain(v.t)} fill sizes="128px" unoptimized />
            </span>
            <span className="vh-rk">{rank}</span>
            <span className="vh-rtype">{v.s ? "쇼츠" : "롱폼"}</span>
            <span className="vh-tt">
                <span className="vh-rch">{v.ch} · 구독자 {fmtKr(v.subs)}</span>
                <h3 className="vh-title">{plain(v.t)}</h3>
            </span>
            <span className="vh-mv"><small>{mvLabel}</small><strong>{mv}</strong></span>
            <span className="vh-rmeta">
                <span className="vh-rtot">{total}</span>
                <span className="vh-rtag">{ago(v.age_d)}</span>
            </span>
        </a>
    );
}

export default async function ShoppingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
    const sp = await searchParams;
    const d = await getShopping();
    if (!d) {
        return (
            <main className="vh-main">
                <h1 className="sh-h1-plain">쿠팡 쇼핑 영상 순위</h1>
                <p className="vh-note">순위를 준비하고 있어요. 잠시 뒤 다시 와 주세요.</p>
            </main>
        );
    }

    const VIEWS = [
        { key: "top", label: "🔥 인기 순위" },
        { key: "small", label: "🌱 작은 채널 대박" },
        { key: "rising", label: "📈 지금 오르는" },
        { key: "cats", label: "🛒 뜨는 품목" },
        { key: "channels", label: "🏆 잘하는 채널" },
    ] as const;
    const view = VIEWS.some((x) => x.key === sp.v) ? sp.v! : "top";
    const w = sp.w === "30" ? "30" : "7";
    const f = sp.f === "long" ? "long" : "shorts";
    const cat = d.cats.some((c) => c.key === sp.cat) ? sp.cat! : "";
    const base = { v: view === "top" ? "" : view, w: w === "7" ? "" : w, f: f === "shorts" ? "" : f, cat };
    const W = d.windows[w];
    const W7 = d.windows["7"];
    const byCat = (vs: V[]) => (cat ? vs.filter((v) => v.cats.includes(cat)) : vs);
    const top = byCat(f === "shorts" ? W.top_shorts : W.top_long).slice(0, 50);
    const small = byCat(f === "shorts" ? W.small_shorts : W.small_long).slice(0, 30);
    const rising = byCat((W7.rising ?? []).filter((v) => v.s === (f === "shorts"))).slice(0, 30);
    const th = f === "shorts" ? d.th.shorts : d.th.long;
    const trend = [...d.cat_trend].sort((a, b) => b.now - a.now);
    const maxN = Math.max(...trend.map((x) => Math.max(x.now, x.prev)), 1);
    const up = [...d.cat_trend].sort((a, b) => (b.now - b.prev) - (a.now - a.prev))[0];
    const hour = new Date(d.generated_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric" });
    const showW = view === "top" || view === "small" || view === "channels";
    const showF = view === "top" || view === "small" || view === "rising";
    const showCat = showF;
    const first = W7.top_shorts[0];
    const brief =
        `이번 주에는 ${trend[0].label} 품목 영상이 가장 많이 떴고, ${up.label} 품목은 지난주보다 ${up.now - up.prev}개 늘었어요.` +
        (first ? ` 쇼츠 조회수 1위는 ${first.ch}의 “${plain(first.t)}”(${fmtKr(first.views)}회)예요.` : "");

    return (
        <main className="vh-main">
            <div className="vh-rhead">
                <p className="vh-live"><span className="vh-live-dot" /><span>Live · {hour} 집계</span></p>
                <h1>
                    <span className="vh-top1000">SHOP TOP 50</span>
                    <span className="vh-h1-sub">유튜브 쿠팡 쇼핑 영상 순위</span>
                </h1>
                <div className="vh-tools">
                    <p className="vh-lead">쿠팡 파트너스로 상품을 소개한 유튜브 영상 중 조회수가 높은 영상과 지금 뜨는 품목을 모았어요 · 2시간마다 바뀌어요</p>
                </div>
            </div>

            <section className="vh-card sh-def" aria-labelledby="sh-def-h">
                <h2 id="sh-def-h">쿠팡 쇼핑 영상이란?</h2>
                <p>
                    <strong>쿠팡 파트너스</strong>는 유튜버·블로거가 쿠팡 상품 링크를 걸고, 그 링크로 구매가 일어나면 판매 금액의 일부를 받는 제휴 프로그램이에요.
                    링크를 건 영상은 설명란에 <em>“이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다”</em> 같은 문구를 꼭 넣어야 해요.
                </p>
                <p>
                    여기서 말하는 <strong>쿠팡 쇼핑 영상</strong>은 이 문구나 링크가 설명란에 있는 영상 중 <strong>상품을 직접 소개하는 채널</strong>이 올린 영상이에요.
                    연예인 장면에 링크만 붙인 영상, 요리법·여행·뉴스처럼 상품 소개가 주가 아닌 영상은 뺐어요.
                    순위는 <strong>조회수</strong> 기준이고, 판매량이나 수익은 공개되지 않아 알 수 없어요.
                </p>
                <ul className="sh-stats">
                    <li><small>이번 주 쿠팡 쇼핑 영상</small><strong>{W7.total.toLocaleString()}개</strong></li>
                    <li><small>기준 넘은 쇼츠 ({fmtKr(d.th.shorts)}회+)</small><strong>{W7.over.shorts.toLocaleString()}개</strong></li>
                    <li><small>기준 넘은 긴 영상 ({fmtKr(d.th.long)}회+)</small><strong>{W7.over.long.toLocaleString()}개</strong></li>
                    <li><small>가장 많이 뜬 품목</small><strong>{trend[0].label}</strong></li>
                    <li><small>가장 많이 는 품목</small><strong>{up.label} <em className="sh-up">+{up.now - up.prev}</em></strong></li>
                </ul>
                <p className="sh-brief">{brief}</p>
            </section>

            <div className="vh-card vh-rfilters">
                <FilterRow label="보기 ▸">
                    {VIEWS.map((x) => (
                        <Chip key={x.key} href={q(base, { v: x.key === "top" ? "" : x.key })} on={view === x.key}>{x.label}</Chip>
                    ))}
                </FilterRow>
                {(showW || showF || showCat) && <div className="vh-rfilters-line" />}
                {showW && (
                    <FilterRow label="기간">
                        <Chip href={q(base, { w: "" })} on={w === "7"}>이번 주</Chip>
                        <Chip href={q(base, { w: "30" })} on={w === "30"}>이번 달</Chip>
                    </FilterRow>
                )}
                {showF && (
                    <FilterRow label="형식">
                        <Chip href={q(base, { f: "" })} on={f === "shorts"}>쇼츠</Chip>
                        <Chip href={q(base, { f: "long" })} on={f === "long"}>롱폼</Chip>
                    </FilterRow>
                )}
                {showCat && (
                    <FilterRow label="품목">
                        <Chip href={q(base, { cat: "" })} on={!cat}>전체</Chip>
                        {d.cats.map((c) => (
                            <Chip key={c.key} href={q(base, { cat: c.key })} on={cat === c.key}>
                                {c.label}<small>{W.cat_counts[c.key] ?? 0}</small>
                            </Chip>
                        ))}
                    </FilterRow>
                )}
            </div>

            {view === "top" && (
                <>
                    <p className="sh-note">{w === "7" ? "최근 7일" : "최근 30일"} 올라온 영상 중 조회수 {fmtKr(th)}회를 넘은 {(f === "shorts" ? W.over.shorts : W.over.long).toLocaleString()}개를 조회수 순서로 보여 줘요.</p>
                    <div className="vh-list vh-rlist">
                        {top.length ? top.map((v, i) => (
                            <Row key={v.id} v={v} rank={i + 1} mvLabel="조회수" mv={`${fmtKr(v.views)}회`} total={`좋아요 ${fmtKr(v.likes)}`} />
                        )) : <p className="vh-note sh-empty">이 조건에 맞는 영상이 아직 없어요.</p>}
                    </div>
                </>
            )}

            {view === "small" && (
                <>
                    <p className="sh-note">구독자 1만 명이 안 되는 채널인데 조회수가 크게 나온 영상이에요. 구독자 대비 많이 나온 순서예요.</p>
                    <div className="vh-list vh-rlist">
                        {small.length ? small.map((v, i) => (
                            <Row key={v.id} v={v} rank={i + 1} mvLabel="구독자 대비"
                                mv={`${Math.round(v.views / Math.max(v.subs, 100)).toLocaleString()}배`}
                                total={`조회 ${fmtKr(v.views)}회 · 구독자 ${fmtKr(v.subs)}명`} />
                        )) : <p className="vh-note sh-empty">이 조건에 맞는 영상이 아직 없어요.</p>}
                    </div>
                </>
            )}

            {view === "rising" && (
                <>
                    <p className="sh-note">최근 24시간 동안 조회수가 가장 많이 늘어난 영상이에요. 올린 지 7일 안 된 영상만 봐요.</p>
                    <div className="vh-list vh-rlist">
                        {rising.length ? rising.map((v, i) => (
                            <Row key={v.id} v={v} rank={i + 1} mvLabel="24시간 증가" mv={`+${fmtKr(v.gain24)}회`} total={`총 ${fmtKr(v.views)}회 · 좋아요 ${fmtKr(v.likes)}`} />
                        )) : <p className="vh-note sh-empty">이 조건에 맞는 영상이 아직 없어요.</p>}
                    </div>
                </>
            )}

            {view === "cats" && (
                <>
                    <p className="sh-note">최근 7일 기준을 넘은 영상 수예요. 제목·태그의 단어로 품목을 나눴고, 한 영상이 여러 품목에 들어갈 수 있어요. 회색은 지난주예요. 품목을 누르면 그 품목 인기 순위로 가요.</p>
                    <div className="vh-card sh-barcard">
                        <ul className="sh-bars">
                            {trend.map((x, i) => (
                                <li key={x.key}>
                                    <span className="sh-bar-rk">{i + 1}</span>
                                    <Link href={q({ v: "", w: "", f: "", cat: "" }, { cat: x.key })} rel="nofollow" className="sh-bar-l">{x.label}</Link>
                                    <span className="sh-bar-t">
                                        <span className="sh-bar-prev" style={{ width: `${(x.prev / maxN) * 100}%` }} />
                                        <span className="sh-bar-now" style={{ width: `${(x.now / maxN) * 100}%` }} />
                                    </span>
                                    <span className="sh-bar-n">
                                        {x.now}개 <span className={x.now >= x.prev ? "up" : "down"}>{x.now >= x.prev ? "▲" : "▼"}{Math.abs(x.now - x.prev)}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </>
            )}

            {view === "channels" && (
                <>
                    <p className="sh-note">{w === "7" ? "최근 7일" : "최근 30일"} 기준을 넘은 영상이 많은 채널이에요. 따라 해 볼 본보기로 보세요.</p>
                    <div className="vh-list vh-rlist">
                        {W.channels.slice(0, 30).map((c, i) => (
                            <a key={c.cid} href={`https://www.youtube.com/channel/${c.cid}`} target="_blank" rel="noopener noreferrer" className="vh-rrow" data-top={i < 3 ? "" : undefined}>
                                <span className="vh-th">
                                    <Image src={`https://img.youtube.com/vi/${c.best}/mqdefault.jpg`} alt={`${c.ch} 대표 영상`} fill sizes="128px" unoptimized />
                                </span>
                                <span className="vh-rk">{i + 1}</span>
                                <span className="vh-tt">
                                    <span className="vh-rch">구독자 {fmtKr(c.subs)}</span>
                                    <h3 className="vh-title">{c.ch}</h3>
                                </span>
                                <span className="vh-mv"><small>기준 넘은 영상</small><strong>{c.hits}개</strong></span>
                                <span className="vh-rmeta">
                                    <span className="vh-rtot">올린 쿠팡 영상 {c.n}개 · 평균 {fmtKr(c.avg)}회</span>
                                </span>
                            </a>
                        ))}
                    </div>
                </>
            )}

            <section className="vh-card sh-how">
                <h2>이렇게 골랐어요</h2>
                <ul className="vh-bullets vh-bullets-sm">
                    <li>설명란에 쿠팡 파트너스 문구나 링크가 있는 영상을 유튜브에서 2시간마다 찾아요. 그 영상을 올린 채널의 다른 영상도 모두 확인해요.</li>
                    <li>상품을 직접 소개하는 채널만 순위에 올려요. 연예인 장면에 링크만 단 채널, 요리법·여행·브이로그 채널은 빼요.</li>
                    <li>조회수는 유튜브 공개 숫자예요. 판매량·수익은 알 수 없어요. 기록은 30일 동안만 보관해요.</li>
                    <li>고정 댓글에만 링크를 단 영상은 찾지 못해요.</li>
                </ul>
                <MetricsDisclosure />
            </section>
        </main>
    );
}
