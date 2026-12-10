import Link from "next/link";
import { listPosts, when } from "@/lib/board";

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
    const want = Math.max(1, parseInt((await searchParams).page ?? "1", 10) || 1);
    const { posts, page, pages } = await listPosts(want);
    return (
        <main className="vh-main vh-article">
            <header className="vh-phead bd-head">
                <div>
                    <h1>자유게시판</h1>
                    <p className="vh-lead">유튜브 이야기, 궁금한 것, 사이트에 바라는 점을 편하게 남겨 주세요.</p>
                </div>
                <Link href="/board/write" className="vh-cta">글쓰기</Link>
            </header>
            {posts.length === 0 ? (
                <div className="vh-card vh-empty">아직 글이 없어요. 첫 글을 남겨 보세요.</div>
            ) : (
                <ul className="bd-list">
                    {posts.map((p) => (
                        <li key={p.id}>
                            <Link href={`/board/${p.id}`} prefetch={false}>
                                <span className="bd-t">
                                    <span>{p.title}</span>
                                    {p.comments > 0 && <b aria-label={`댓글 ${p.comments}개`}>{p.comments}</b>}
                                </span>
                                <span className="bd-m"><span>{p.nick}</span><time dateTime={p.at}>{when(p.at)}</time></span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
            {pages > 1 && (
                <nav className="vh-pager" aria-label="게시판 쪽">
                    {Array.from({ length: pages }, (_, i) => i + 1)
                        .filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 2)
                        .map((n) => (
                            <Link key={n} href={`/board?page=${n}`} prefetch={false} aria-current={n === page ? "page" : undefined}>{n}</Link>
                        ))}
                </nav>
            )}
        </main>
    );
}
