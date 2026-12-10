import type { Metadata } from "next";
import "./board.css";

// 방문자가 쓴 글은 검색엔진에 내보내지 않는다. 사이트맵에도 넣지 않는다
export const metadata: Metadata = { title: "자유게시판", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function BoardLayout({ children }: { children: React.ReactNode }) {
    return <div className="mx-auto w-full max-w-7xl">{children}</div>;
}
