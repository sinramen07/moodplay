import type { Track } from "./youtube";

export type DiscoveryKind = "mood" | "genre";

export interface PlaylistPreset {
  /** YouTube playlist ID (PL..., UU..., OLAK..., etc.) — 쉽게 교체 가능 */
  listId: string;
  /** 짧은 라벨 */
  label: string;
  /** 표시 제목 */
  title: string;
  /** 짧은 분위기/장르 설명 */
  subtitle: string;
  /** 분위기(mood) 또는 장르(genre) 구분 */
  kind: DiscoveryKind;
  /** 카드 포인트 배경 톤 (hex) */
  toneColor: string;
  /** 첫 진입 시 빈 화면 없이 즉시 표시할 프리뷰 트랙 */
  previewTrack: Track;
}

/**
 * 현재 한국 YouTube 인기곡 Top 100 공식 차트 재생목록
 */
export const KOREA_TOP_100_PRESET: PlaylistPreset = {
  listId: "PL4fGSI1pDJn6jXS_Tv_N9B8Z0HTRVJE0m",
  label: "한국 Top 100",
  title: "한국 인기곡 Top 100",
  subtitle: "지금 한국 유튜브에서 가장 많이 듣는 실시간 인기곡 차트",
  kind: "genre",
  toneColor: "#2d2438",
  previewTrack: {
    id: "GxChUrrY4bc",
    title: "꿈꾸던 어른이 되었나요?",
    author: "머무르",
    accentHint: "#2d2438",
  },
};

/**
 * 분위기 · 장르별 선택 카탈로그 (실제 공개 재생목록 검증 완료)
 * listId만 교체하면 원하는 공개 유튜브 재생목록으로 손쉽게 변경할 수 있습니다.
 */
export const DISCOVERY_PRESETS: PlaylistPreset[] = [
  // 분위기 (Mood)
  {
    listId: "PLJrlhDfEQCMDhbbfo2lXI_EHWB1l80cpM",
    label: "새벽 감성",
    title: "새벽 감성 플레이리스트",
    subtitle: "고요한 밤에 어울리는 잔잔한 인디·감성곡",
    kind: "mood",
    toneColor: "#2c243a",
    previewTrack: {
      id: "d2ytH5mymWY",
      title: "취기를 빌려",
      author: "산들",
      accentHint: "#2c243a",
    },
  },
  {
    listId: "UUSJ4gkVC6NrvII8umztf0Ow",
    label: "집중 · 로파이",
    title: "Lofi Girl — 로파이 스터디 & 칠",
    subtitle: "공부·작업 몰입을 돕는 차분한 로파이 비트",
    kind: "mood",
    toneColor: "#222c3c",
    previewTrack: {
      id: "lTRiuFIWV54",
      title: "1 A.M Study Session [lofi hip hop/chill beats]",
      author: "Lofi Girl",
      accentHint: "#222c3c",
    },
  },
  {
    listId: "UUJhjE7wbdYAae1G25m0tHAA",
    label: "카페 · 재즈",
    title: "Cafe Music BGM — 카페 재즈",
    subtitle: "따뜻한 커피 한 잔과 어울리는 부드러운 재즈",
    kind: "mood",
    toneColor: "#3a2b22",
    previewTrack: {
      id: "f02mOEt11OQ",
      title: "Warm Cafe Jazz & Bossa Nova",
      author: "Cafe Music BGM channel",
      accentHint: "#3a2b22",
    },
  },
  {
    listId: "PLj58L0jvQ4a7EjUAGrP_Yck_zrli7vboG",
    label: "드라이브",
    title: "드라이브 팝 플레이리스트",
    subtitle: "기분 전환이 필요할 때 듣기 좋은 시원한 팝송",
    kind: "mood",
    toneColor: "#1d333b",
    previewTrack: {
      id: "6QMsRYGbOVs",
      title: "2002",
      author: "Anne-Marie",
      accentHint: "#1d333b",
    },
  },

  // 장르 (Genre)
  {
    listId: "PLms4f2OY0buHuV9YMshmbfLytT3F9N5hb",
    label: "R&B · 힙합",
    title: "감성 R&B & 힙합",
    subtitle: "트렌디하고 몽환적인 한국 R&B·감성 힙합",
    kind: "genre",
    toneColor: "#3b222a",
    previewTrack: {
      id: "RpJuM0OcLEc",
      title: "저는 아직 놓아주는 법을 모르는데요",
      author: "Ruru (루루)",
      accentHint: "#3b222a",
    },
  },
  {
    listId: "PL9Mn3nwlgCxbeEv7hTEISpYOCWZDtp0ln",
    label: "발라드",
    title: "한국 발라드 명곡",
    subtitle: "오래도록 사랑받는 감성 한국 발라드 모음",
    kind: "genre",
    toneColor: "#332a28",
    previewTrack: {
      id: "af7rA2Rqsqw",
      title: "너무 늦었잖아요",
      author: "변진섭",
      accentHint: "#332a28",
    },
  },
  {
    listId: "PLv3dunIgALfweFTuc3dxOCV207FmGIks4",
    label: "K-POP",
    title: "K-POP 최신 인기가요",
    subtitle: "지금 가장 핫한 K-POP 히트 트랙 모음",
    kind: "genre",
    toneColor: "#242842",
    previewTrack: {
      id: "GxChUrrY4bc",
      title: "꿈꾸던 어른이 되었나요?",
      author: "머무르",
      accentHint: "#242842",
    },
  },
  {
    listId: "PLNIOIzEHtNJb6vZyIFTUocImfK54WKfuY",
    label: "인스트루멘탈",
    title: "Quiet Quest — 앰비언트 피아노",
    subtitle: "가사 없이 고요하게 흐르는 피아노·연주곡",
    kind: "genre",
    toneColor: "#1f322d",
    previewTrack: {
      id: "sjkrrmBnpGE",
      title: "Ambient Study Music To Concentrate",
      author: "Quiet Quest",
      accentHint: "#1f322d",
    },
  },
];

/**
 * 사이드바 추천 프리셋 빠른 선택용 (한국 Top 100 + 주요 프리셋 3종)
 */
export const PLAYLIST_PRESETS: PlaylistPreset[] = [
  KOREA_TOP_100_PRESET,
  DISCOVERY_PRESETS[4], // R&B · 힙합 (PLms4f2OY0buHuV9YMshmbfLytT3F9N5hb)
  DISCOVERY_PRESETS[1], // 집중 · 로파이
  DISCOVERY_PRESETS[2], // 카페 · 재즈
];
