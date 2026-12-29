// 파일 화면(FilesView)의 영어 번역. 키는 한국어 원문 그대로.
// {이름} 꼴 자리표시자는 번역에도 똑같이 남겨야 한다 (tests/i18n.test.ts가 검사).
export const EN_FILES: Record<string, string> = {
  // 상단 바 · 접속 표시
  "공유 바탕화면": "Shared Desktop",
  "공유 바탕화면 아이콘": "Shared Desktop icons",
  "접속 확인 실패": "Presence check failed",
  "접속자 · {count}명": "Online · {count}",
  "접속 인원 확인 중": "Checking who's online",
  "언어 선택": "Choose language",
  "현재 접속자 없음": "No one online",
  "현재 접속 인원": "Currently online",
  "다시 확인": "Check again",
  "나": "Me",
  "확인하고 있습니다": "Checking",
  "접속 중인 사람이 없습니다": "No one is online",
  "접속 인원을 불러오지 못했습니다": "Couldn't load who's online",
  "올리는 중 {count}개": "Uploading {count}",
  "받는 중 {count}개": "Downloading {count}",
  "{name} 진행률": "{name} progress",

  // 캔버스 · 아이콘
  "폴더 내용": "Folder contents",
  "폴더": "Folder",
  "파일": "File",
  "{name} 메뉴": "{name} menu",
  "책상 정리 중": "Tidying the desk",
  "폴더 여는 중": "Opening folder",
  "잠시만 기다려 주세요": "Just a moment",
  "불러오지 못했어요": "Couldn't load",
  "다시 시도": "Try again",
  "공유 배치를 불러오지 못해 자동으로 정렬했습니다":
    "Couldn't load the shared layout, so icons were arranged automatically",
  "여기에 놓아 주세요": "Drop it here",
  "{target}에 업로드합니다": "Files will be uploaded to {target}",
  "이 폴더": "this folder",
  "{count}개": "{count} items",

  // 폴더 창
  "{name} 창": "{name} window",
  "여는 중": "Opening",
  "최소화": "Minimize",
  "최대화": "Maximize",
  "복원": "Restore",
  "닫기": "Close",
  "뒤로": "Back",
  "폴더 주소": "Folder address",
  "폴더 주소 입력": "Folder address input",
  "폴더 주소를 찾지 못했습니다": "Couldn't find that folder address",
  "{name} 안에서 검색": "Search in {name}",
  "이 폴더 검색": "Search this folder",
  "이 폴더와 하위 폴더 검색어": "Search term for this folder and subfolders",
  "검색": "Search",
  "+ 폴더": "+ Folder",
  "폴더 메모": "Folder note",
  "{count}개 항목": "{count} items",
  "{count}개 항목 선택": "{count} items selected",

  // 폴더 우측 미리보기
  "{name} 폴더 미리보기": "{name} folder preview",
  "이전 파일": "Previous file",
  "다음 파일": "Next file",
  "이전 이미지": "Previous image",
  "미리보기 너비 조절": "Resize preview",
  "원본 열기": "Open original",
  "연결이 끊겨 마지막으로 본 목록입니다": "Offline — showing the last list you saw",
  "다음 이미지": "Next image",
  "폴더 미리보기 닫기": "Close folder preview",

  // 검색 결과 창
  "{query} 검색 결과 창": "Search results window for {query}",
  "검색 결과 — {query}": "Search results — {query}",
  "찾는 중": "Searching",
  "검색 결과 닫기": "Close search results",
  "가상 검색결과": "Virtual results",
  "범위: {path} 및 하위 폴더": "Scope: {path} and subfolders",
  "파일 이름을 찾고 있어요": "Looking for file names",
  "폴더와 하위 폴더를 살펴보고 있습니다": "Scanning folders and subfolders",
  "검색하지 못했어요": "Search failed",
  "검색 결과가 없습니다": "No results found",
  "다른 파일 이름으로 찾아보세요": "Try a different file name",
  "폴더 열기": "Open folder",
  "열기": "Open",
  "다운로드": "Download",
  "원본 내려받기": "Download original",
  "{name} 원본 내려받기": "Download original of {name}",
  "‘{name}’ 내려받기를 시작했습니다": "Started downloading ‘{name}’",
  "원래 위치": "Original location",
  "{name} 검색 결과 메뉴": "{name} search result menu",
  "{count}개 검색 결과": "{count} search results",
  "일부 결과만 표시했습니다": "Showing only some results",
  "{count}개 항목 확인": "Checked {count} items",
  "검색어를 입력해 주세요": "Please enter a search term",
  "파일을 검색하지 못했습니다": "Couldn't search files",
  "검색: {query}": "Search: {query}",

  // 휴지통
  "휴지통": "Trash",
  "휴지통 창": "Trash window",
  "휴지통 열기": "Open trash",
  "휴지통이 비어 있어요.": "The trash is empty.",
  "삭제한 항목은 여기에 30일 동안 보관됩니다.":
    "Deleted items are kept here for 30 days.",
  "{date} 삭제": "Deleted {date}",
  "휴지통 보관 중": "In the trash",
  // "삭제 확인"은 EN_ADMIN에도 있는 키 — 값이 반드시 같아야 한다 (tests/i18n.test.ts).
  "삭제 확인": "Confirm deletion",
  "★ 누르고 자동 업데이트": "★ Star and auto-update",
  "켜는 중…": "Turning on…",
  "자동 업데이트를 켜지 못했습니다": "Could not turn on automatic updates",
  "이제 자정에 자동으로 업데이트됩니다.": "Updates now happen automatically at midnight.",
  "상위 폴더를 만들지 못해 하위 폴더 {count}개를 건너뛰었습니다": "Skipped {count} subfolders because their parent could not be created",
  "취소": "Cancel",
  "완전 삭제": "Delete forever",
  "여러 개 고르기": "Select several",
  "고르기 끝내기": "Stop selecting",
  "{count}개 선택": "{count} selected",
  "고른 것에 할 일": "Actions for selected items",
  "상위 폴더로": "Move up",
  "완전히 삭제할까요? 되돌릴 수 없습니다.": "Delete forever? This cannot be undone.",
  "{count}개 항목 · 30일 후 자동 삭제":
    "{count} items · auto-deleted after 30 days",
  "모두 삭제 확인": "Confirm delete all",
  "비우기…": "Empty…",
  "복원했습니다": "Restored",
  "완전히 삭제했습니다": "Permanently deleted",
  "휴지통을 비웠습니다": "Emptied the trash",
  "휴지통 작업에 실패했습니다": "The trash operation failed",
  "휴지통을 불러오지 못했습니다": "Couldn't load the trash",
  "휴지통에 넣지 못했습니다": "Couldn't move it to the trash",
  "‘{name}’을 휴지통에 넣었습니다": "Moved ‘{name}’ to the trash",

  // 미리보기 · 메모장 편집
  "{name} 미리보기": "{name} preview",
  "{name} 내용": "{name} content",
  "여는 중…": "Opening…",
  "저장": "Save",
  "저장 중…": "Saving…",
  "↓ 다운로드": "↓ Download",
  "메모장으로 편집": "Edit in Notepad",
  "ShareDesk에서 열기": "Open in ShareDesk",
  ".txt 파일만 여기에서 편집할 수 있습니다.": "Only .txt files can be edited here.",
  // 역할 4단계(#80): 편집 권한이 없는 역할의 메모장·폴더 메모 읽기 전용 사유.
  "저장 권한이 없어 읽기 전용입니다.":
    "Read-only because you don't have permission to save.",
  "최신 버전 정보를 확인할 수 없어 읽기 전용입니다. 새로고침 후 다시 열어 주세요.":
    "Read-only because the latest version info is unavailable. Refresh and open it again.",
  "올바른 UTF-8 텍스트가 아니어서 글자가 손상될 수 있습니다. 이 화면에서는 저장할 수 없습니다.":
    "This isn't valid UTF-8 text, so characters may be corrupted. It can't be saved here.",
  "1 MiB를 넘는 파일은 앞부분만 표시하며 읽기 전용입니다.":
    "Files over 1 MiB show only the beginning and are read-only.",
  "최신 버전 정보가 없어 저장하지 않았습니다. 새로고침 후 다시 열어 주세요.":
    "Not saved because the latest version info is missing. Refresh and open it again.",
  "텍스트 파일은 1 MiB까지 저장할 수 있습니다.":
    "Text files can be saved up to 1 MiB.",
  "텍스트 파일을 저장했습니다": "Text file saved",
  "텍스트는 저장했지만 아이콘 위치를 저장하지 못했습니다":
    "The text was saved, but the icon position wasn't",
  "다른 사람이 먼저 파일을 바꿨습니다. 현재 글은 덮어쓰지 않았습니다.":
    "Someone else changed this file first. Your text was not overwritten.",
  "텍스트 파일을 저장하지 못했습니다": "Couldn't save the text file",
  "텍스트 파일을 저장하는 중입니다. 저장이 끝난 뒤 다시 시도해 주세요":
    "The text file is still saving. Please try again once saving finishes",
  "저장하지 않은 내용이 있습니다. 변경 내용을 버릴까요?":
    "You have unsaved changes. Discard them?",
  "새 이름의 파일은 미리보기를 지원하지 않아 창을 닫았습니다":
    "The renamed file can't be previewed, so the window was closed",
  "내용을 불러오지 못했습니다": "Couldn't load the content",

  // 폴더 메모 창
  "{name} 폴더 메모": "{name} folder note",
  "{name} · 폴더 메모": "{name} · Folder note",
  "메모를 여는 중…": "Opening note…",
  "폴더 메모 내용": "Folder note content",
  "저장됨": "Saved",
  "저장하지 않은 변경 있음": "Unsaved changes",
  "폴더 메모를 저장했습니다": "Folder note saved",
  "다른 사람이 먼저 메모를 바꿨습니다. 현재 글은 덮어쓰지 않았습니다.":
    "Someone else changed this note first. Your text was not overwritten.",
  "폴더 메모를 저장하지 못했습니다": "Couldn't save the folder note",
  "폴더 메모를 불러오지 못했습니다": "Couldn't load the folder note",

  // 작업표시줄
  "공유 바탕화면 전체 검색": "Search the entire shared desktop",
  "전체 파일 검색": "Search all files",
  "전체 파일 검색어": "Search term for all files",
  "열린 창": "Open windows",
  "전송 중 {count}개 · {name}": "Transferring {count} · {name}",
  "다운로드 우선": "Download first",
  // "관리자"는 EN_ADMIN에도 있는 키 — 값이 반드시 같아야 한다 (tests/i18n.test.ts).
  "관리자": "Admin",
  "손님": "Guest",
  "나가기": "Leave",

  // 컨텍스트 메뉴
  "바탕화면 메뉴": "Desktop menu",
  "새 탭에서 보기": "Open in new tab",
  "원래 위치 열기": "Open original location",
  "상위 폴더로 이동": "Move to parent folder",
  "상위 폴더를 찾지 못했습니다 — 새로고침해 주세요":
    "Couldn't find the parent folder — please refresh",
  "이름 바꾸기": "Rename",
  "Google Drive로 공유…": "Share via Google Drive…",
  "삭제…": "Delete…",
  "새 폴더": "New folder",
  "새 메모장": "New notepad",
  "파일 업로드…": "Upload files…",
  "새로고침": "Refresh",
  "해 질 녘": "Dusk",
  "깊은 밤": "Deep Night",
  "여명": "Dawn",
  "밤바다": "Night Tide",
  "내 배경": "My wallpaper",
  "벚꽃 오후": "Blossom Afternoon",
  "가을 간이역": "Autumn Station",
  "비 오는 골목": "Rainy Alley",
  "눈 내리는 산장": "Snowy Cabin",
  "오로라 호수": "Aurora Lake",
  "반딧불 숲": "Firefly Forest",

  // 파일 이동·배치 알림
  "다른 사람이 먼저 옮긴 위치를 반영했습니다":
    "Applied a position someone else saved first",
  "아이콘 위치를 저장하지 못했습니다": "Couldn't save the icon position",
  "항목 정보가 오래되어 옮기지 못했습니다 — 잠시 후 다시 시도해 주세요":
    "The item info was stale, so it wasn't moved — please try again shortly",
  "‘{name}’ 항목을 옮겼습니다": "Moved ‘{name}’",
  "‘{name}’ 항목의 실제 위치를 확인하고 있습니다":
    "Checking where ‘{name}’ actually is",
  "옮기지 못했습니다": "Couldn't move it",
  "‘{name}’ 항목의 원본과 대상 폴더를 다시 불러왔습니다":
    "Reloaded the source and destination folders for ‘{name}’",
  "‘{name}’ 항목의 이동 결과를 확인하지 못했습니다 — 새로고침해 주세요":
    "Couldn't confirm the move result for ‘{name}’ — please refresh",

  // 다중 선택 일괄 이동·휴지통 알림
  "{count}개 항목을 옮겼습니다": "Moved {count} items",
  "{count}개 항목을 휴지통에 넣었습니다": "Moved {count} items to the trash",
  "{count}개 항목을 옮기지 못했습니다": "Couldn't move {count} items",
  "{count}개 항목을 휴지통에 넣지 못했습니다":
    "Couldn't move {count} items to the trash",
  "{ok}개 옮김, {fail}개 실패했습니다": "Moved {ok}, {fail} failed",
  "{ok}개 휴지통 이동, {fail}개 실패했습니다":
    "{ok} moved to trash, {fail} failed",
  "{message} — 새로고침해 주세요": "{message} — please refresh",

  // 업로드 · 메모장 생성
  "드라이브 업로드에 실패했습니다": "Drive upload failed",
  "드라이브 업로드 세션이 만료되었습니다": "The Drive upload session expired",
  "네트워크 연결이 끊겼습니다": "The network connection was lost",
  "업로드 응답 시간이 초과되었습니다": "The upload response timed out",
  "드라이브 업로드가 더 진행되지 않습니다": "The Drive upload is no longer progressing",
  "서버의 업로드 위치가 파일 크기를 넘었습니다": "The server's upload offset exceeds the file size",
  "업로드에 실패했습니다": "Upload failed",
  // 새로고침 뒤 이어올리기
  "이어받을 업로드 {count}개": "{count} uploads to resume",
  "파일 다시 선택": "Select file again",
  "버리기": "Discard",
  "이어받을 파일을 여기에 놓아 주세요": "Drop files here to resume uploading",
  "선택한 파일이 이어받을 업로드와 다릅니다 · {name}":
    "The selected file doesn't match the upload to resume · {name}",
  "업로드 예약이 만료되어 처음부터 다시 올려야 합니다 · {name}":
    "The upload reservation expired. Upload the file again from the start · {name}",
  "{name} 업로드를 이어받아 완료했습니다": "Resumed and finished uploading {name}",
  "업로드 기록을 불러오지 못했습니다": "Couldn't load pending uploads",
  "업로드 기록을 지우지 못했습니다": "Couldn't discard the pending upload",
  "실패": "failed",
  "일부 파일을 올리지 못했습니다 · {failures}":
    "Some files didn't upload · {failures}",
  "{count}개 파일을 올렸습니다": "Uploaded {count} files",
  "폴더를 읽는 중입니다": "Reading the folder…",
  "드롭한 폴더를 읽지 못했습니다": "Couldn't read the dropped folder",
  "올릴 항목이 없습니다": "Nothing to upload",
  "폴더 {folders}개와 파일 {files}개를 올렸습니다":
    "Uploaded {folders} folders and {files} files",
  "점(.)으로 시작하는 이름이라 {count}개를 건너뛰었습니다":
    "Skipped {count} items whose names start with a dot (.)",
  "일부 폴더를 만들지 못했습니다 · {failures}":
    "Some folders couldn't be created · {failures}",
  "상위 폴더를 만들지 못해 {count}개 파일을 건너뛰었습니다":
    "Skipped {count} files because their parent folder couldn't be created",
  "새 메모장을 만들지 못했습니다": "Couldn't create a new notepad",
  "‘{name}’ 메모장은 만들었습니다 — 최신 목록을 다시 불러옵니다":
    "The notepad ‘{name}’ was created — reloading the latest list",
  "‘{name}’ 메모장은 만들었지만 바로 열지 못했습니다 — 새로고침해 주세요":
    "The notepad ‘{name}’ was created but couldn't be opened right away — please refresh",
  "‘{name}’ 메모장을 만들었습니다": "Created the notepad ‘{name}’",
  "‘{name}’ 메모장은 만들었지만 목록을 새로고치지 못했습니다 — 새로고침해 주세요":
    "The notepad ‘{name}’ was created but the list couldn't be refreshed — please refresh",

  // 외부 공유 링크
  "공유 링크": "Share link",
  "링크를 아는 사람은 로그인 없이 이 파일 하나만 내려받을 수 있습니다.": "Anyone with the link can download just this one file, no sign-in needed.",
  "정한 기간이 지나면 링크는 저절로 만료되고, 언제든 먼저 취소할 수도 있습니다.": "The link expires on its own after the period you choose, and you can cancel it earlier at any time.",
  "공유 링크를 불러오는 중입니다…": "Loading share links…",
  "새 공유 링크": "New share link",
  "만료 기간": "Expires after",
  "만드는 중…": "Creating…",
  "링크 만들기": "Create link",
  "링크가 준비됐습니다": "Your link is ready",
  "공유 링크 주소": "Share link address",
  "복사": "Copy",
  "활성 링크": "Active links",
  "이 파일의 활성 링크가 없습니다.": "This file has no active links.",
  "{time} 만료": "Expires {time}",
  "{name}님이 만듦": "Created by {name}",
  "취소 중…": "Canceling…",
  "링크 취소": "Cancel link",
  "공유 링크를 복사했습니다.": "The share link was copied.",
  "이미 만료되었거나 취소된 링크입니다.": "That link had already expired or been revoked.",
  "공유 링크를 취소했습니다. 이제 그 링크로는 받을 수 없습니다.": "The share link was canceled. It can no longer be used to download.",
  "공유 링크를 불러오지 못했습니다": "Could not load the share links",
  "공유 링크를 만들지 못했습니다": "Could not create the share link",
  "공유 링크를 취소하지 못했습니다": "Could not cancel the share link",
  "아래 주소를 직접 선택해 복사해 주세요": "Please select and copy the address below yourself",
  // 다운로드
  "다운로드에 실패했습니다": "Download failed",
  "다운로드를 시작하지 못했습니다": "Couldn't start the download",

  // 업로드 목록(#42)
  "업로드가 몰려 처리하지 못했습니다. 다시 시도해 주세요":
    "Too many uploads at once. Please try again",
  "업로드 목록": "Uploads",
  "업로드 목록 닫기": "Close uploads",
  "올리는 중 {percent}%": "Uploading {percent}%",
  "마무리 중": "Finishing",
  "업로드 실패": "Upload failed",
  "전체 업로드 진행률": "Overall upload progress",
  "업로드 {done}/{total}": "Uploads {done}/{total}",
  "외 {count}개": "{count} more",
  // 동시 다운로드 목록
  "다운로드 목록": "Downloads",
  "다운로드 목록 닫기": "Close downloads",
  "선택한 {count}개 다운로드": "Download {count} selected",
  "선택한 {count}개를 삭제할까요?": "Delete {count} selected items?",
  "{place}에서: {names}": "In {place}: {names}",
  "{names} 외 {count}개": "{names} and {count} more",
  "선택한 {count}개 삭제…": "Delete {count} selected…",
  "선택한 {count}개 상위 폴더로": "Move {count} up a folder",
  "다운로드 {count}개": "{count} downloads",
  "{done}/{total} 완료": "{done}/{total} done",
  "대기 중": "Waiting",
  "받는 중": "Downloading",
  "받는 중 {percent}%": "Downloading {percent}%",
  "완료": "Done",
  "다운로드 실패": "Failed",

  // 피드백
  "운영자에게 피드백 보내기": "Send feedback to the operator",
  "피드백 보내기": "Send feedback",
  "피드백 닫기": "Close feedback",
  "보내는 사람": "From",
  "보낸 사람 이메일": "Sender email",
  "제목": "Subject",
  "예: 파일을 찾기 어려워요": "e.g. It's hard to find files",
  "내용": "Message",
  "불편했던 점이나 필요한 기능을 적어 주세요.":
    "Tell us what felt awkward or what you need.",
  "보내는 중…": "Sending…",
  "보내기": "Send",
  "피드백을 보냈습니다": "Feedback sent",
  "피드백을 보내지 못했습니다": "Couldn't send feedback",

  // 업데이트
  "업데이트": "Update",
  "업데이트, 새 버전 {version} 있음": "Update, new version {version} available",
  "ShareDesk 업데이트": "ShareDesk Update",
  "업데이트 창 닫기": "Close update window",
  "현재 버전과 새 버전을 확인하는 중입니다…":
    "Checking the current and latest versions…",
  "설치 저장소 연결이 필요합니다.": "The install repository needs to be connected.",
  "새 버전 {version}을 사용할 수 있습니다.": "New version {version} is available.",
  "최신 버전을 사용하고 있습니다.": "You are on the latest version.",
  "현재 버전": "Current version",
  "최신 버전": "Latest version",
  "업데이트 상태": "Update status",
  "새 버전 있음": "New version available",
  "새 버전 없음": "Up to date",
  "설치 저장소": "Install repository",
  "연결되지 않음": "Not connected",
  "설치 저장소를 연결해 주세요.": "Please connect the install repository.",
  "설정 확인이나 기존 설치 전환 방법을 안내에서 확인한 뒤 다시 시도해 주세요.":
    "Check the guide for verifying settings or migrating an existing install, then try again.",
  "설치 저장소 연결 안내 열기": "Open the repository connection guide",
  "업데이트 하기를 누르면 ShareDesk가 업데이트를 시작하고 이 창에 진행 상황을 보여 줍니다.":
    "Press Update now and ShareDesk will start the update and show its progress in this window.",
  "업데이트를 시작하고 있습니다": "Starting the update",
  "업데이트를 적용하고 있습니다. 몇 분 걸릴 수 있습니다":
    "Applying the update. This can take a few minutes",
  "새 버전을 배포하고 있습니다. 잠시 뒤 자동으로 확인됩니다":
    "Deploying the new version. It will be confirmed automatically shortly",
  "업데이트가 끝났습니다. 새로고침하면 새 버전 {version}이 적용됩니다.":
    "The update is finished. Refresh to switch to version {version}.",
  "업데이트가 끝났습니다. 새로고침하면 새 버전이 적용됩니다.":
    "The update is finished. Refresh to switch to the new version.",
  "업데이트에 실패했습니다. 잠시 후 다시 시도해 주세요.":
    "The update failed. Please try again shortly.",
  "자세한 기록 보기": "View detailed logs",
  "반영 확인이 늦어지고 있습니다. 잠시 후 새로고침으로 확인해 주세요.":
    "Confirming the rollout is taking a while. Please refresh shortly to check.",
  "자동으로 적용되지는 않습니다. 아래 버튼을 누른 뒤 GitHub Actions 화면에서":
    "This does not apply automatically. Press the button below, then on the GitHub Actions page click",
  "를 눌러야 업데이트가 시작됩니다.": " to start the update.",
  "원클릭 업데이트도 켤 수 있습니다.": "One-click updates can be enabled too.",
  "Vercel 환경 변수에 SHAREDESK_GITHUB_TOKEN을 추가하면 이 창에서 바로 업데이트할 수 있습니다.":
    "Add SHAREDESK_GITHUB_TOKEN to your Vercel environment variables to update right from this window.",
  "원클릭 업데이트 설정 안내 열기": "Open the one-click update setup guide",
  "업데이트 하기": "Update now",
  "GitHub에 별 남기기": "Star on GitHub",
  "별 남기기 창 닫기": "Close the star window",
  "ShareDesk는 GitHub 저장소의 별로 응원을 받습니다. 업데이트를 시작하려면 별 남기기에 동의해 주세요. 관리자 GitHub 계정으로 별이 추가됩니다.":
    "ShareDesk is supported by stars on its GitHub repository. Please agree to leave a star to start the update. The star is added with the administrator's GitHub account.",
  "저장소 열기": "Open the repository",
  "별 남기고 업데이트": "Star and update",
  "업데이트 상태를 확인하지 못했습니다": "Couldn't check the update status",
  "업데이트를 시작하지 못했습니다": "Couldn't start the update",

  // 새 폴더·이름 바꾸기·삭제 다이얼로그
  "을 삭제할까요?": " — delete it?",
  "휴지통으로 이동하며, 30일이 지나면 자동으로 완전히 삭제됩니다.":
    "It moves to the trash and is permanently deleted after 30 days.",
  "폴더 이름": "Folder name",
  "새 이름": "New name",
  "예: 여름 여행": "e.g. Summer trip",
  "처리 중…": "Working…",
  "만들기": "Create",
  "삭제하기": "Delete",
  "‘{name}’ 폴더를 만들었습니다": "Created the ‘{name}’ folder",
  "이름을 바꿨습니다": "Renamed",
  "작업을 마치지 못했습니다": "Couldn't finish the operation",

  // Google Drive 공유 다이얼로그 (ShareDialog)
  "Google Drive로 공유": "Share via Google Drive",
  "받는 사람의 Google Drive 공유 문서함에도 표시됩니다.":
    "It also appears in the recipient's “Shared with me” in Google Drive.",
  "ShareDesk 안의 공동 접근은 바뀌지 않습니다.":
    "Shared access inside ShareDesk stays the same.",
  "공유 정보를 불러오는 중입니다…": "Loading sharing info…",
  "공유 정보를 불러오지 못했습니다": "Couldn't load sharing info",
  "새 Google Drive 공유": "New Google Drive share",
  "새로 공유": "New share",
  "받는 사람": "Recipient",
  "공유할 수 있는 새 사용자가 없습니다": "No new users to share with",
  "권한": "Permission",
  "보기": "View",
  "편집": "Edit",
  "Google 알림 이메일 보내기 (기본 꺼짐)":
    "Send a Google notification email (off by default)",
  "공유 중…": "Sharing…",
  "공유하기": "Share",
  "현재 직접 공유 권한": "Current direct permissions",
  "ShareDesk에서 추가한 직접 권한이 없습니다.":
    "No direct permissions added from ShareDesk.",
  "회수 필요": "Needs removal",
  "{name} 권한": "{name} permission",
  "변경 중…": "Changing…",
  "변경": "Change",
  "해제 중…": "Removing…",
  "공유 해제": "Remove access",
  "Google Drive 공유 권한을 처리하는 중입니다…":
    "Processing Google Drive sharing permissions…",
  "‘{name}’의 Google Drive 공유를 추가했습니다":
    "Added Google Drive sharing for ‘{name}’",
  "공유는 반영됐지만 최신 권한 목록을 불러오지 못했습니다":
    "The share was added, but the latest permission list couldn't be loaded",
  "공유를 추가하지 못했습니다": "Couldn't add the share",
  "{name}님의 권한을 변경했습니다": "Changed {name}'s permission",
  "권한은 변경됐지만 최신 권한 목록을 불러오지 못했습니다":
    "The permission was changed, but the latest permission list couldn't be loaded",
  "권한을 변경하지 못했습니다": "Couldn't change the permission",
  "{name}님의 공유 권한을 회수했습니다": "Removed {name}'s access",
  "권한은 회수됐지만 최신 권한 목록을 불러오지 못했습니다":
    "Access was removed, but the latest permission list couldn't be loaded",
  "공유 권한을 회수하지 못했습니다": "Couldn't remove access",

  // 공개 링크·간이 링크·데스크 채팅
  "채팅": "Chat",
  "읽지 않은 메시지 {count}개": "{count} unread messages",
  "데스크 채팅": "Desk chat",
  "채팅을 불러오는 중입니다…": "Loading chat…",
  "채팅을 불러오지 못했습니다": "Couldn't load chat",
  "첫 메시지를 남겨 보세요.": "Send the first message.",
  "메시지": "Message",
  "메시지 입력": "Type a message",
  "메시지를 보내지 못했습니다": "Couldn't send the message",
  "메시지를 확인하지 못했습니다": "Couldn't confirm the message",
  "1시간 빠른 공유": "Quick share for 1 hour",
  "공유 링크 관리…": "Manage share links…",
  "1시간 공유 링크를 만들어 복사했습니다.":
    "Created and copied a 1-hour share link.",
  "간이 링크": "Quick link",
  "간이 링크 만들기": "Create quick link",
  "생성된 링크": "Created links",

  // 좁은 화면 목록
  "올리기": "Upload",
  "목록을 불러오지 못했습니다": "Couldn't load the list",
  "불러오는 중입니다…": "Loading…",
  "이 폴더는 비어 있습니다.": "This folder is empty.",
  "새 폴더 이름": "New folder name",
  "폴더를 만들었습니다.": "Folder created.",
  "폴더를 만들지 못했습니다": "Couldn't create the folder",
  "올렸습니다.": "Uploaded.",

  // 데스크 간 받기
  "다른 데스크에서 받기": "Receive from another desk",
  "다른 ShareDesk에서 만든 공유 링크를 붙여넣으면 이 데스크로 복사합니다.":
    "Paste a share link created on another ShareDesk to copy it here.",
  "링크 확인": "Check link",
  "이 데스크로 받기": "Receive to this desk",
  "멈추기": "Stop",
  "링크를 확인하지 못했습니다. 주소와 만료 여부를 살펴 주세요.":
    "Could not read that link. Check the address and whether it has expired.",
  "폴더 “{name}” · 파일 {count}개": "Folder “{name}” · {count} files",
  "파일 “{name}”": "File “{name}”",
  "항목이 너무 많거나 깊어 일부만 담았습니다. 안쪽 폴더의 링크를 따로 만들어 받아 주세요.":
    "There were too many or too deeply nested items, so only part of them was collected. Make a separate link for the inner folder and receive that.",
  "받는 중 {done}/{total}": "Receiving {done}/{total}",
  "받지 못한 항목 {count}개": "{count} items could not be received",
  "{count}개를 받았습니다.": "Received {count} items.",
  "받기를 멈췄습니다. {count}개까지 옮겼습니다.":
    "Stopped receiving. {count} items were copied.",
  "{count}개를 받고 {failed}개를 실패했습니다.":
    "Received {count} items; {failed} failed.",
  "받는 중 문제가 생겼습니다.": "Something went wrong while receiving.",
  "파일을 놓으면 바로 1시간 링크를 만듭니다":
    "Drop files to create 1-hour links right away",
  "체크된 파일은 1시간 뒤 실제 파일도 자동으로 삭제됩니다.":
    "Checked files are also permanently deleted after 1 hour.",
  "파일 고르기": "Choose files",
  "공유 중인 링크 보기": "View active links",
  "아직 만든 간이 링크가 없습니다.": "No quick links yet.",
  "링크는 만든 시점부터 1시간 동안 열립니다.":
    "Links stay open for 1 hour after creation.",
  "업로드 결과를 확인하지 못했습니다": "Couldn't confirm the upload",
  "공유 링크를 확인하지 못했습니다": "Couldn't confirm the share link",
  "파일을 옮기지 못했습니다": "Couldn't move the file",
  "파일을 데스크 바탕화면에 남겼습니다.":
    "Kept the file on the desk desktop.",
  "공유 중인 링크": "Active share links",
  "공유 링크를 멈췄습니다.": "Stopped the share link.",
  "공유를 멈췄습니다": "Sharing stopped",
  "공유 멈추기": "Stop sharing",
  "공유를 멈추지 못했습니다": "Couldn't stop sharing",
  "멈추는 중…": "Stopping…",
  "현재 공유 중인 링크가 없습니다.": "There are no active share links.",
  "활성 링크 {count}개": "{count} active links",
  "링크를 아는 사람은 로그인 없이 이 폴더 안을 둘러보고 파일을 받을 수 있습니다.":
    "Anyone with the link can browse this folder and download its files without signing in.",
  "이 항목의 활성 링크가 없습니다.": "This item has no active links.",

  // 업로드·용량·링크 서버 오류
  "파일 크기를 확인해 주세요": "Check the file size",
  "한 번에 올릴 수 있는 파일 크기를 넘었습니다":
    "The file exceeds the per-upload size limit",
  "이 데스크에 남은 저장 용량이 부족합니다":
    "This desk does not have enough storage available",
  "진행 중인 업로드가 너무 많습니다. 잠시 후 다시 시도해 주세요":
    "Too many uploads are in progress. Try again shortly",
  "업로드를 다시 시도해 주세요": "Try the upload again",
  "업로드 예약을 다시 시도해 주세요": "Try reserving the upload again",
  "업로드 예약 갱신을 다시 시도해 주세요":
    "Try renewing the upload reservation again",
  "업로드 예약 정보가 일치하지 않습니다":
    "The upload reservation does not match",
  "업로드 예약을 찾지 못했습니다": "The upload reservation was not found",
  "업로드 완료 예약을 찾지 못했습니다":
    "The upload completion reservation was not found",
  "업로드된 파일 정보가 일치하지 않습니다":
    "The uploaded file information does not match",
  "업로드된 파일 크기가 일치하지 않습니다":
    "The uploaded file size does not match",
  "이미 완료 처리한 업로드 파일입니다":
    "This uploaded file was already completed",
  "업로드 완료 처리를 다시 시도해 주세요":
    "Try completing the upload again",
  "삭제를 기다리는 간이 링크 파일입니다":
    "This quick-link file is waiting to be deleted",
  "활성 공유 링크가 너무 많습니다. 오래된 링크를 취소하고 다시 만들어 주세요":
    "There are too many active share links. Stop an older link and try again",
  "정리 대기 중인 간이 링크가 많습니다. 잠시 후 다시 시도해 주세요":
    "Too many quick-link files are waiting for cleanup. Try again shortly",

  // 공용 오류
  "세션이 만료되었습니다": "Your session has expired",
  "요청에 실패했습니다": "The request failed",
  "폴더를 불러오지 못했습니다": "Couldn't load the folder",
  "바탕화면을 불러오지 못했습니다": "Couldn't load the desktop",
  "공유 배치를 불러오지 못했습니다": "Couldn't load the shared layout",
  "수정일 없음": "No modified date",
  // 데스크톱 위젯 (src/app/widget)
  "{name}을(를) 저장했습니다": "Saved {name}",
  "위젯 모드": "Widget mode",
  "서랍": "Drawer",
  "서랍 — 파일을 놓고 여는 미니 데스크": "Drawer — a mini desk to drop and open files",
  "창가": "Window",
  "창가 — 접속자와 최근 파일": "Window — who's online and recent files",
  "브라우저에서 데스크 열기": "Open the desk in a browser",
  "아직 올린 파일이 없습니다": "Nothing has been uploaded yet",
  "빈 폴더입니다": "This folder is empty",
  "파일을 여기에 놓으면 데스크에 올라갑니다": "Drop files here to put them on the desk",
  "여기에 놓기": "Drop here",
  "공유 바탕화면에 올립니다": "Uploads to the shared desktop",
  "이 폴더에 올립니다": "Uploads to this folder",
  "{count}명": "{count} online",
  "전송 중": "Transferring",
  "최근 올라온 파일": "Recently uploaded",
  "파일 내려받기": "Download file",
  "데스크 용량": "Desk storage",
  "사용 중": "In use",
  "올리는 중": "Uploading",
  "제한": "Limit",
  "없음": "None",
  "1시간 링크 복사": "Copy a 1-hour link",
  "벽": "Wall",
  "벽 붙임 — 화면 가장자리에 숨겨 두고, 손잡이에 마우스를 대면 펼칩니다": "Wall — tucks the widget into the screen edge; point at the handle to open it",
  "위젯을 업데이트하면 벽 붙임을 쓸 수 있습니다": "Update the widget to use Wall mode",
  "벽에 붙이지 못했습니다": "Couldn't attach the widget to the screen edge",
  "위젯 배치": "Widget placement",
  "압정": "Pin",
  "바탕화면에 압정처럼 고정 — 다른 창 뒤, 바탕화면 위에 머무릅니다": "Pin — fixes the widget to the desktop like a pushpin; it stays behind other windows, on top of the desktop",
  "위젯을 업데이트하면 압정을 쓸 수 있습니다": "Update the widget to use Pin",
  "압정을 바꾸지 못했습니다": "Couldn't change the pin",
  "파일 올리기…": "Upload files…",
  "데스크에 로그인": "Sign in to the desk",
  "초대받은 데스크에 내 Google 계정으로 로그인합니다. 처음 한 번만 호스트가 준 초대 코드를 입력합니다.":
    "Sign in to the desk you were invited to with your Google account. You enter the host's invite code only once.",
  "관리자에게 받은 초대 코드를 입력하세요. 처음 한 번만 필요합니다.":
    "Enter the invite code from your admin. You only need it once.",

  // 공개 폴더 (#10)
  "공개 폴더에는 하위 폴더를 만들 수 없습니다": "Subfolders cannot be created in a public folder",
  "공개 폴더는 이동하거나 이름을 바꿀 수 없습니다": "A public folder cannot be moved or renamed",
  "공개 폴더의 파일 크기 한도를 넘었습니다": "This exceeds the file size limit of the public folder",
  "공개 폴더의 파일 개수 한도를 넘었습니다": "This exceeds the file count limit of the public folder",
  "공개 폴더의 저장 용량 한도를 넘었습니다": "This exceeds the storage limit of the public folder",
  "공개 폴더에 진행 중인 업로드가 많습니다. 잠시 후 다시 시도해 주세요": "Too many uploads are in progress for this public folder. Please try again later",
  "공개 폴더가 없거나 닫혀 있습니다": "This public folder does not exist or is closed",
  "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요": "Too many requests. Please try again later",

  // 공개 폴더 화면 (#10)
  "공개폴더: {name}": "Public folder: {name}",
  "관리자: 아이콘을 끌어 위치를 바꿀 수 있습니다": "Admin: drag icons to rearrange them",
  "위치를 저장하지 못했습니다": "Couldn't save the position",
  "이 공개 폴더는 닫혀 있습니다": "This public folder is closed",
  "아직 파일이 없습니다": "No files yet",
  "올리는 중 {current}/{total}": "Uploading {current}/{total}",
  "올렸습니다": "Uploaded",
  "{name}을(를) 올리지 못했습니다": "Couldn't upload {name}",
  "{name}: {reason}": "{name}: {reason}",
  "폴더는 올릴 수 없습니다 — 파일만 올려 주세요": "Folders cannot be uploaded — files only",
  "두 번 눌러 내려받기": "Double-click to download",

  // 사이드바 (#11)
  "부가 기능": "More features",
  "부가 기능 열기": "Open more features",
  "부가 기능 닫기": "Close more features",
  "링크와 받기": "Links & receive",
  "공개 폴더 입장": "Enter public folders",
  "입장할 수 있는 공개 폴더가 없습니다.": "No public folders you can enter.",
  // 데스크톱 위젯 내려받기 (#27)
  "데스크톱 위젯": "Desktop widget",
  "바탕화면 구석에 작은 데스크를 띄웁니다. 설치는 선택입니다.":
    "Keeps a small desk in a corner of your screen. Installing it is optional.",
  "위젯 내려받기": "Download the widget",
  "위젯 안내": "Widget guide",
  "닉네임을 바꾸시겠습니까?": "Change your nickname?",
  "예": "Yes",
  "아니오": "No",
  "새 버전": "New version",
  "새 스페이스": "New space",
  "파일 검색": "Search files",
  "공개 폴더는 등록을 해제한 뒤에 지울 수 있습니다": "Unregister the public folder before deleting it",
  "폴더 색": "Folder color",
  "기본": "Default",
  "빨강": "Red",
  "주황": "Orange",
  "노랑": "Yellow",
  "초록": "Green",
  "파랑": "Blue",
  "남색": "Indigo",
  "보라": "Violet",
  "폴더 색을 저장하지 못했습니다": "Couldn't save the folder color",
  "색 값을 확인해 주세요": "Please check the color value",
  "색을 지정한 폴더가 너무 많습니다": "Too many folders have colors set",
  // 항목 속성 (#14)
  "속성": "Properties",
  "종류": "Kind",
  "크기": "Size",
  "마지막 수정": "Last modified",
  "올린 사람": "Uploaded by",
  "내려받기": "Downloads",
  "{count}번": "{count} times",
  "공개 링크 방문자": "Public link visitor",
  "아직 없음": "None yet",
  "속성을 읽지 못했습니다": "Couldn't read the properties",
  "{extension} 파일": "{extension} file",
  "스크린샷을 복사해 붙여넣어도(Ctrl+V) 바로 올라갑니다.": "Pasting a copied screenshot (Ctrl+V) uploads it right away.",
  "두 번 눌러 열기": "Double-click to open",
  "올리지 못했습니다 · {failures}": "Upload failed · {failures}",
  "(눌러서 닫기)": "(tap to dismiss)",
  "사진 찍기": "Take a photo",
  "검색 닫기": "Close search",
  "공유": "Share",
  "휴지통에 넣기": "Move to trash",
  "휴지통에 넣을까요?": "Move it to the trash?",
  "상위 폴더로 옮겼습니다": "Moved to the parent folder",
  "아직 메시지가 없습니다": "No messages yet",
  // 안 본 새 파일 배지 (#16 C-2)
  "새 파일": "New file",
  "새 파일 {count}개": "{count} new files",
  // 파일 라벨 색과 폴더 창 필터 (#16 C-7)
  "라벨 색": "Label color",
  "라벨로 거르기": "Filter by label",
  "모두": "All",
  "라벨 색을 저장하지 못했습니다": "Couldn't save the label color",
  // 공유 링크 받아 갔는지 (#17 B-7)
  "링크로 받음": "Via share link",
  "{count}회 · 마지막 {time}": "{count} times · last {time}",
  "받아 감 {count}회 · 마지막 {time}": "Downloaded {count} times · last {time}",
  "아직 받아 간 기록 없음": "Not downloaded yet",
  // 공개 폴더 보내는 사람 이름 (#17 B-4)
  "손님 · {name}": "Guest · {name}",
  "보내는 사람 (선택)": "From (optional)",
  "이름 (선택)": "Name (optional)",
  "보내는 사람 이름은 40자까지 쓸 수 있습니다": "The sender name can be up to 40 characters",
  // 공개 폴더 안내문 (#17 B-5)
  "안내문": "Notice",
  // 공개 폴더 안내문 펼치기 (#17 B-5)
  "더 보기": "Show more",
  // 공유 링크 받기 화면 (#17 B-3)
  "미리보기": "Preview",
  "앞부분만 보여 줍니다": "Showing only the beginning",
  "위치": "Location",
  "공유 폴더": "Shared folder",
  "공유 파일": "Shared file",
  "이 링크는 {time}에 닫힙니다": "This link closes at {time}",
  "이 링크는 {time}에 닫혔습니다": "This link closed at {time}",
  "파일 {count}개": "{count} files",
  "보낸 사람": "From",
  "남은 시간": "Time left",
  "이 링크는 닫혔습니다": "This link has closed",
  "받기": "Download",
  "{name} 받기": "Download {name}",
  "모두 받기 ({count})": "Download all ({count})",
  "내려받는 중 {done}/{total}": "Downloading {done}/{total}",
  "{count}개를 내려받았습니다": "Downloaded {count} files",
  "{done}개 받음 · {failed}개 실패": "{done} downloaded · {failed} failed",
  "링크가 만료되었거나 존재하지 않습니다": "The link has expired or does not exist",
  "닫혔습니다": "Closed",
  "{days}일 {time} 남음": "{days}d {time} left",
  "{time} 남음": "{time} left",
  "링크 주소 복사": "Copy link address",
  // 공개 폴더 여러 파일 받기 (#17 B-6)
  "고르기": "Select",
  "선택 {count}개 받기": "Download {count} selected",
  // 최근 파일 창 (#16 C-1)
  "최근 파일": "Recent files",
  "파일 기록": "File history",
  "기간": "Period",
  "{count}일": "{count}d",
  "두 번 누르면 열고, Enter나 위치 열기로 원래 자리를 엽니다": "Double-click to open · Enter or Open location goes to where it is",
  "위치 열기": "Open location",
  "{name} 위치 열기": "Open location of {name}",
  "최근 파일을 불러오는 중입니다…": "Loading recent files…",
  "최근 {days}일 동안 올리거나 바꾼 파일이 없습니다.": "No files were uploaded or changed in the last {days} days.",
  "최근 파일을 불러오지 못했습니다": "Couldn't load recent files",
  "지워짐": "Deleted",
  "위치를 확인하지 못했습니다": "Couldn't confirm the location",
  "일부 위치는 확인하지 못했습니다": "Some locations couldn't be confirmed",
  "멤버": "Member",
  "{count}회": "{count} times",
  "방금 전": "Just now",
  "{count}분 전": "{count} min ago",
  "{count}시간 전": "{count} hr ago",
  "어제 {time}": "Yesterday {time}",
  // CLI 연결 창(#34)
  "CLI 연결": "Connect CLI",
  "터미널이나 AI 에이전트가 이 데스크의 파일을 보고, 받고, 올릴 수 있는 토큰입니다.": "A token that lets a terminal or an AI agent list, download, and upload this desk's files.",
  "토큰은 지금 한 번만 보입니다. 내 이름으로 동작하며, 관리자가 기기 세션에서 끊을 수 있습니다.": "The token is shown only once. It acts as you, and an admin can revoke it from device sessions.",
  "토큰이 준비됐습니다": "Your token is ready",
  "CLI 토큰": "CLI token",
  "토큰 복사": "Copy token",
  "로그인 명령 복사": "Copy login command",
  "토큰을 복사했습니다.": "Token copied.",
  "로그인 명령을 복사했습니다.": "Login command copied.",
  "그 다음부터는 ls · get · put · mkdir 로 씁니다. 자세한 사용법은 docs/CLI.md 에 있습니다.": "Then use ls · get · put · mkdir. Full usage is in docs/CLI.md.",
  "새 CLI 토큰": "New CLI token",
  "어디서 쓰는 토큰인지 (선택)": "Where this token is used (optional)",
  "예: 집 PC Claude": "e.g. Home PC Claude",
  "토큰 만들기": "Create token",
  "토큰을 만들지 못했습니다": "Could not create the token",
  "아래 값을 직접 선택해 복사해 주세요": "Please select and copy the value below yourself",
  "손님 세션은 CLI 토큰을 만들 수 없습니다": "Guest sessions cannot create CLI tokens",
  "라벨은 1~74자이고 제어 문자를 쓸 수 없습니다": "The label must be 1–74 characters without control characters",
  "승인된 멤버만 CLI 토큰을 만들 수 있습니다": "Only approved members can create CLI tokens",

  "저장소 폴더에서 이 명령을 치고, 토큰을 묻는 자리에 붙여 넣습니다:": "Run this in your repository folder and paste the token when asked:",
  "에이전트에게는 토큰을 SHAREDESK_TOKEN 환경변수로 주세요 — 명령 인자나 채팅에 넣으면 기록에 남습니다.": "Give agents the token through the SHAREDESK_TOKEN environment variable — command arguments and chat messages leave it in logs.",
  "CLI 토큰은 5개까지 만들 수 있습니다. 관리자에게 오래된 토큰을 끊어 달라고 하세요": "You can have up to 5 CLI tokens. Ask an admin to revoke an old one",

};
