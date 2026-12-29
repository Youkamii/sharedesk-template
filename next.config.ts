import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 스페이스 rewrite가 원래 호스트를 쓰도록 한다. 127.0.0.1이 localhost로
  // 바뀌면 Next가 외부 요청으로 다시 보내면서 스페이스 문맥을 잃는다.
  skipProxyUrlNormalize: true,
  // 공유 링크 받기 화면(#17 B-3)은 다른 사이트의 틀(iframe) 안에서 열리지 않게
  // 한다 — 링크만 아는 외부에 여는 무서명 화면이라, 옛 폴더 목록 HTML
  // (/api/share/<linkId>)과 같은 수준(frame-ancestors 'none')을 지킨다.
  async headers() {
    return [
      {
        // 배경 그림과 글꼴(493KB)은 이름이 곧 내용이다(src/lib/wallpapers.ts) — 들어올
        // 때마다 바뀌었는지 묻지 않는다(#50).
        source: "/:kind(art|fonts)/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=2592000, stale-while-revalidate=31536000",
          },
        ],
      },
      {
        source: "/public/share/:linkId",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
