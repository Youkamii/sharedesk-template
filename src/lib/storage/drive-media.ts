import { INVISIBLE_CHARS, type EntryMedia } from "./types";

// Drive는 사진과 영상을 받을 때 파일에 적힌 정보를 스스로 읽어 둔다(#55). 목록을 읽을 때 함께
// 받으면 되고, 목록 읽는 시간은 달라지지 않는다. 위치(location)는 요청하지 않는다 — 집에서 찍은
// 사진이면 집 주소가 데스크의 모두에게 보인다.
const IMAGE_FIELDS =
  "width,height,rotation,cameraMake,cameraModel,lens,exposureTime,aperture,focalLength,isoSpeed";
const VIDEO_FIELDS = "videoMediaMetadata(width,height,durationMillis)";
// 올린 때와 찍은 때의 이름이 v2와 v3에서 다르다.
export const MEDIA_FIELDS_V2 = `createdDate,imageMediaMetadata(${IMAGE_FIELDS},date),${VIDEO_FIELDS}`;
export const MEDIA_FIELDS_V3 = `createdTime,imageMediaMetadata(${IMAGE_FIELDS},time),${VIDEO_FIELDS}`;

export interface DriveMediaFields {
  imageMediaMetadata?: {
    width?: number;
    height?: number;
    // 시계 방향으로 90도씩 돌린 횟수. width·height는 돌리기 전의 값이다.
    rotation?: number;
    date?: string;
    time?: string;
    cameraMake?: string;
    cameraModel?: string;
    lens?: string;
    exposureTime?: number;
    aperture?: number;
    focalLength?: number;
    isoSpeed?: number;
  };
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string | number;
  };
}

const MAX_TEXT_LENGTH = 80;
const INVISIBLE = new RegExp(`[${INVISIBLE_CHARS}]`, "g");

// 파일을 만든 사람이 마음대로 적을 수 있는 글이다.
function cleanText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return (
    value.replace(INVISIBLE, "").trim().slice(0, MAX_TEXT_LENGTH) || undefined
  );
}

function positive(value: unknown): number | undefined {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number > 0
    ? number
    : undefined;
}

// 사진 안의 시각은 "2025:07:16 18:20:07" 꼴이고 시간대가 없다. 찍은 곳의 시계 그대로 옮긴다.
// 시계를 맞추지 않은 카메라는 0000:00:00처럼 없는 날짜를 적는다.
function takenAt(value: unknown): string | undefined {
  const parts =
    typeof value === "string"
      ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(value)
      : null;
  if (!parts) return undefined;
  const [, year, month, day, hour, minute, second] = parts;
  const local = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  const time = Date.parse(`${local}Z`);
  return Number.isFinite(time) &&
    new Date(time).toISOString().startsWith(local) &&
    Number(year) > 1800
    ? local
    : undefined;
}

// "Canon"과 "Canon EOS R6"처럼 모델 이름에 회사가 이미 있으면 한 번만 적는다.
function cameraName(make: unknown, model: unknown): string | undefined {
  const maker = cleanText(make);
  const name = cleanText(model);
  if (!maker || !name) return name ?? maker;
  const brand = maker.split(" ")[0].toLowerCase();
  return name.toLowerCase().startsWith(brand) ? name : `${maker} ${name}`;
}

/** 화면에 보일 사진·영상 정보. 알 수 있는 것이 하나도 없으면 undefined. */
export function entryMediaOf({
  imageMediaMetadata: image,
  videoMediaMetadata: video,
}: DriveMediaFields): EntryMedia | undefined {
  const width = positive(image?.width ?? video?.width);
  const height = positive(image?.height ?? video?.height);
  const turned = (image?.rotation ?? 0) % 2 !== 0;
  const duration = positive(video?.durationMillis);
  const media: EntryMedia = {
    width: turned ? height : width,
    height: turned ? width : height,
    takenAt: takenAt(image?.date ?? image?.time),
    camera: cameraName(image?.cameraMake, image?.cameraModel),
    lens: cleanText(image?.lens),
    aperture: positive(image?.aperture),
    exposure: positive(image?.exposureTime),
    iso: positive(image?.isoSpeed),
    focalLength: positive(image?.focalLength),
    duration: duration && duration / 1000,
  };
  // 목록에 실려 나가므로 모르는 칸은 아예 뺀다.
  const known = Object.entries(media).filter(([, value]) => value !== undefined);
  return known.length > 0 ? (Object.fromEntries(known) as EntryMedia) : undefined;
}
