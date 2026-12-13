import Link from "next/link";
import { notFound } from "next/navigation";
import { getPost, when } from "@/lib/board";
import { DeleteButton, WriteForm } from "../forms";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const post = /^\d{1,9}$/.test(id) ? await getPost(Number(id)) : null;
    if (!post) notFound();
    return (
        <main className="vh-main vh-article">
            <Link href="/board" className="vh-back">← 목록</Link>
            <article className="vh-card bd-post">
                <h1>{post.title}</h1>
                <div className="bd-by">
                    <b>{post.nick}</b><time dateTime={post.at}>{when(post.at)}</time>
                    <DeleteButton postId={post.id} />
                </div>
                <p className="bd-body">{post.body}</p>
            </article>
            <section className="vh-card bd-comments">
                <h2>댓글 {post.comments.length}</h2>
                {post.comments.length > 0 && (
                    <ul>
                        {post.comments.map((c) => (
                            <li key={c.id} className={c.admin ? "bd-admin" : undefined}>
                                <div className="bd-by">
                                    <b>{c.nick}</b>
                                    {c.admin && <span className="bd-badge">운영자</span>}
                                    <time dateTime={c.at}>{when(c.at)}</time>
                                    {!c.admin && <DeleteButton postId={post.id} commentId={c.id} />}
                                </div>
                                <p className="bd-body">{c.body}</p>
                            </li>
                        ))}
                    </ul>
                )}
                <WriteForm postId={post.id} />
            </section>
        </main>
    );
}
