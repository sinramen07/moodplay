"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, RotateCcw, Settings } from "lucide-react";
import {
  compressAndSaveCustomBackground,
  DEFAULT_DISPLAY_SETTINGS,
  type BackgroundStyle,
  type DisplaySettings,
  type ThumbnailAlign,
  type ThumbnailSize,
  type UiThemeMode,
} from "@/lib/settingsStore";

interface SettingsPopoverProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  settings: DisplaySettings;
  effectiveUiTheme: UiThemeMode;
  activeToneHex: string;
  customBgImage: string | null;
  pillBorderClass: string;
  onUpdate: (patch: Partial<DisplaySettings>) => void;
  onResetCustomBg: () => void;
  onResetAll: () => void;
}

const BACKGROUND_OPTIONS: Array<{
  value: BackgroundStyle;
  label: string;
  desc: string;
}> = [
  { value: "one-tone", label: "원톤 (썸네일 색조)", desc: "썸네일 톤에 맞춘 단색" },
  { value: "blur-ambient", label: "블러 앰비언트", desc: "은은하게 번지는 썸네일 배경" },
  { value: "minimal-dark", label: "미니멀 다크", desc: "집중을 돕는 차분한 다크" },
  { value: "custom-image", label: "내 사진", desc: "직접 올린 배경 이미지" },
];

const UI_THEME_OPTIONS: Array<{ value: UiThemeMode; label: string }> = [
  { value: "dark", label: "다크 고정" },
  { value: "light", label: "라이트 고정" },
];

const SIZE_OPTIONS: Array<{ value: ThumbnailSize; label: string }> = [
  { value: "sm", label: "작게" },
  { value: "md", label: "보통" },
  { value: "lg", label: "크게" },
];

const ALIGN_OPTIONS: Array<{ value: ThumbnailAlign; label: string }> = [
  { value: "left", label: "왼쪽" },
  { value: "center", label: "중앙" },
  { value: "right", label: "오른쪽" },
];

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={[
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer",
        checked ? "bg-white" : "bg-white/20",
      ].join(" ")}
    >
      <span
        className={[
          "inline-block h-3.5 w-3.5 rounded-full shadow-sm transition-transform duration-200",
          checked
            ? "translate-x-[18px] bg-neutral-950"
            : "translate-x-[3px] bg-white/85",
        ].join(" ")}
      />
    </button>
  );
}

export function SettingsPopover({
  isOpen,
  onOpenChange,
  settings,
  effectiveUiTheme,
  activeToneHex,
  customBgImage,
  pillBorderClass,
  onUpdate,
  onResetCustomBg,
  onResetAll,
}: SettingsPopoverProps) {
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        containerRef.current &&
        target &&
        !containerRef.current.contains(target)
      ) {
        onOpenChange(false);
      }
    };

    const handleWindowBlur = () => {
      if (document.activeElement?.tagName === "IFRAME") {
        onOpenChange(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onOpenChange]);

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadError(null);
    setIsProcessingImage(true);

    const result = await compressAndSaveCustomBackground(file);
    setIsProcessingImage(false);

    if (!result.ok) {
      setUploadError(result.error);
      return;
    }

    onUpdate({
      backgroundStyle: "custom-image",
      customBgBlur: 3,
      customBgLuminance: result.luminance,
      customBgTone: result.toneHex,
    });
  };

  const isModified =
    settings.backgroundStyle !== DEFAULT_DISPLAY_SETTINGS.backgroundStyle ||
    settings.autoUiTheme !== DEFAULT_DISPLAY_SETTINGS.autoUiTheme ||
    settings.manualUiTheme !== DEFAULT_DISPLAY_SETTINGS.manualUiTheme ||
    settings.showEqualizer !== DEFAULT_DISPLAY_SETTINGS.showEqualizer ||
    settings.showShortcutHint !== DEFAULT_DISPLAY_SETTINGS.showShortcutHint ||
    settings.thumbnailSize !== DEFAULT_DISPLAY_SETTINGS.thumbnailSize ||
    settings.thumbnailAlign !== DEFAULT_DISPLAY_SETTINGS.thumbnailAlign ||
    settings.customBgBlur !== DEFAULT_DISPLAY_SETTINGS.customBgBlur ||
    Boolean(customBgImage);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenChange(!isOpen);
        }}
        aria-label="화면 설정"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="화면 설정"
        className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-1000 cursor-pointer ${pillBorderClass}`}
      >
        <Settings
          className={`h-4 w-4 opacity-85 transition-transform duration-300 ${
            isOpen ? "rotate-45" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="화면 설정"
          className="fixed right-4 top-20 sm:absolute sm:right-0 sm:top-11 z-40 max-h-[82dvh] w-[min(20rem,calc(100vw-2rem))] sm:w-80 overflow-y-auto rounded-2xl border border-white/15 bg-neutral-950/90 p-4 text-neutral-100 shadow-2xl backdrop-blur-2xl"
        >
          {/* Hidden Image File Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            aria-label="배경 이미지 파일 선택"
            className="hidden"
          />

          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <span className="text-xs font-semibold tracking-tight text-white">
              화면 설정
            </span>
            {isModified && (
              <button
                type="button"
                onClick={() => {
                  setUploadError(null);
                  onResetAll();
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-neutral-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>초기화</span>
              </button>
            )}
          </div>

          <div className="mt-3.5 space-y-4">
            {/* 1. Background Style */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-neutral-400">
                배경 스타일
              </p>
              <div className="space-y-1">
                {BACKGROUND_OPTIONS.map((option) => {
                  const active = settings.backgroundStyle === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setUploadError(null);
                        onUpdate({ backgroundStyle: option.value });
                      }}
                      className={[
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-colors cursor-pointer",
                        active
                          ? "bg-white text-neutral-950"
                          : "bg-white/[0.06] text-neutral-200 hover:bg-white/[0.11]",
                      ].join(" ")}
                    >
                      <span className="text-xs font-medium">
                        {option.label}
                      </span>
                      <span
                        className={`text-[10px] ${
                          active ? "text-neutral-600" : "text-neutral-400"
                        }`}
                      >
                        {option.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Photo Upload Controls */}
              {(settings.backgroundStyle === "custom-image" ||
                customBgImage) && (
                <div className="mt-2 space-y-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex items-center gap-2.5">
                    {customBgImage && (
                      <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={customBgImage}
                          alt="업로드된 배경 미리보기"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isProcessingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-neutral-950 hover:bg-neutral-200 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isProcessingImage ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>압축 중</span>
                          </>
                        ) : (
                          <>
                            <ImagePlus className="h-3.5 w-3.5" />
                            <span>사진 선택</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isProcessingImage}
                        onClick={() => {
                          setUploadError(null);
                          onResetCustomBg();
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-neutral-200 hover:bg-white/[0.12] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <span>기본으로 초기화</span>
                      </button>
                    </div>
                  </div>

                  {/* Blur Strength Slider */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-neutral-300">배경 흐림(Blur)</span>
                      <span className="tabular-nums text-neutral-400">
                        {settings.customBgBlur}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      step={1}
                      value={settings.customBgBlur}
                      aria-label="배경 흐림 강도"
                      onChange={(e) =>
                        onUpdate({ customBgBlur: Number(e.target.value) })
                      }
                      className="h-1.5 w-full cursor-pointer accent-white"
                    />
                  </div>

                  {!customBgImage && !uploadError && (
                    <p className="text-[10px] leading-relaxed text-neutral-400">
                      사진은 브라우저 내에서 최대 1920px로 압축되어 로컬에만
                      저장됩니다.
                    </p>
                  )}

                  {uploadError && (
                    <p
                      role="alert"
                      className="text-[11px] font-medium text-rose-300"
                    >
                      {uploadError}
                    </p>
                  )}
                </div>
              )}

              {/* Auto UI Theme Adaptation Toggle + Manual Lock */}
              <div className="mt-2.5 space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: activeToneHex }}
                      className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/30 transition-colors duration-700"
                    />
                    <div>
                      <p className="text-xs font-medium text-neutral-100">
                        자동 UI 색상 맞춤
                      </p>
                      <p className="text-[10px] text-neutral-400">
                        {settings.autoUiTheme
                          ? `배경 색조 자동 연동 (${effectiveUiTheme === "light" ? "라이트 UI" : "다크 UI"})`
                          : `수동 고정 (${settings.manualUiTheme === "light" ? "라이트 UI" : "다크 UI"})`}
                      </p>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.autoUiTheme}
                    onChange={(next) =>
                      onUpdate({
                        autoUiTheme: next,
                        manualUiTheme: next
                          ? settings.manualUiTheme
                          : effectiveUiTheme,
                      })
                    }
                    label="자동 UI 색상 맞춤"
                  />
                </div>

                {!settings.autoUiTheme && (
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.06] p-1">
                    {UI_THEME_OPTIONS.map((option) => {
                      const active = settings.manualUiTheme === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() =>
                            onUpdate({ manualUiTheme: option.value })
                          }
                          className={[
                            "rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "bg-white text-neutral-950 shadow-sm"
                              : "text-neutral-300 hover:text-white",
                          ].join(" ")}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 2 & 3. Toggle Switches */}
            <div className="space-y-2.5 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-neutral-200">
                  이퀄라이저 바 표시
                </span>
                <ToggleSwitch
                  checked={settings.showEqualizer}
                  onChange={(next) => onUpdate({ showEqualizer: next })}
                  label="이퀄라이저 바 표시"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-200">
                  하단 단축키 힌트 표시
                </span>
                <ToggleSwitch
                  checked={settings.showShortcutHint}
                  onChange={(next) => onUpdate({ showShortcutHint: next })}
                  label="하단 단축키 힌트 표시"
                />
              </div>
            </div>

            {/* 4. Thumbnail Size */}
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <p className="text-[11px] font-medium text-neutral-400">
                썸네일 크기
              </p>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.06] p-1">
                {SIZE_OPTIONS.map((option) => {
                  const active = settings.thumbnailSize === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onUpdate({ thumbnailSize: option.value })}
                      className={[
                        "rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer",
                        active
                          ? "bg-white text-neutral-950 shadow-sm"
                          : "text-neutral-300 hover:text-white",
                      ].join(" ")}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5. Thumbnail Alignment */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-neutral-400">
                썸네일 위치
              </p>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.06] p-1">
                {ALIGN_OPTIONS.map((option) => {
                  const active = settings.thumbnailAlign === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onUpdate({ thumbnailAlign: option.value })}
                      className={[
                        "rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer",
                        active
                          ? "bg-white text-neutral-950 shadow-sm"
                          : "text-neutral-300 hover:text-white",
                      ].join(" ")}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
