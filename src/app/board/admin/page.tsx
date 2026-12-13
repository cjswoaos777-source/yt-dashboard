import type { Metadata } from "next";
import { AdminDelete } from "./admin-delete";

// 알림 메일의 '답글·지우기' 링크가 여는 화면. 토큰은 주소의 # 뒤에 있어 서버 기록에 남지 않는다
export const metadata: Metadata = { title: "게시판 글 관리", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function AdminPage() {
    return (
        <main className="vh-main vh-article">
            <header className="vh-phead"><h1>게시판 글 관리</h1></header>
            <AdminDelete />
        </main>
    );
}
