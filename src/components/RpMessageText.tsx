"use client";

import { Fragment, useMemo } from "react";
import { parseRpText } from "@/lib/rpParser";
import { stripThinkTags } from "@/lib/thinkFilter";
import { cn } from "@/lib/utils";

interface RpMessageTextProps {
  text: string;
  isUser?: boolean;
  isStreaming?: boolean;
}

function renderMultilineText(content: string, keyPrefix: string) {
  const lines = content.split("\n");
  return lines.map((line, idx) => (
    <Fragment key={`${keyPrefix}-${idx}`}>
      {line}
      {idx < lines.length - 1 && <br />}
    </Fragment>
  ));
}

export function RpMessageText({
  text,
  isUser = false,
  isStreaming = false,
}: RpMessageTextProps) {
  const cleanedText = useMemo(() => stripThinkTags(text), [text]);
  const paragraphs = useMemo(
    () => (cleanedText ? cleanedText.split(/\n{2,}/) : [""]),
    [cleanedText]
  );

  return (
    <div className="space-y-2.5 text-[14.5px] leading-[1.68] wrap-break-word sm:text-[15px]">
      {paragraphs.map((para, pIdx) => {
        const segments = parseRpText(para);
        const isLastParagraph = pIdx === paragraphs.length - 1;
        return (
          <p key={pIdx}>
            {segments.map((seg, sIdx) => {
              if (seg.type === "action") {
                return (
                  <em
                    key={sIdx}
                    className={cn(
                      "italic",
                      isUser ? "text-[#F1E5E5]/80" : "text-zinc-400/95"
                    )}
                  >
                    {renderMultilineText(seg.text, `a-${pIdx}-${sIdx}`)}
                  </em>
                );
              }
              if (seg.type === "dialogue") {
                return (
                  <span
                    key={sIdx}
                    className={cn(
                      "font-medium",
                      isUser ? "text-white" : "text-zinc-50"
                    )}
                  >
                    {renderMultilineText(seg.text, `d-${pIdx}-${sIdx}`)}
                  </span>
                );
              }
              if (seg.type === "dialogue-emphasis") {
                return (
                  <em
                    key={sIdx}
                    className={cn(
                      "italic font-medium",
                      isUser ? "text-white" : "text-zinc-50"
                    )}
                  >
                    {renderMultilineText(seg.text, `de-${pIdx}-${sIdx}`)}
                  </em>
                );
              }
              if (seg.type === "emphasis") {
                return (
                  <strong
                    key={sIdx}
                    className={cn(
                      "font-semibold",
                      isUser ? "text-white" : "text-[#E2B8B8]"
                    )}
                  >
                    {renderMultilineText(seg.text, `e-${pIdx}-${sIdx}`)}
                  </strong>
                );
              }
              return (
                <span
                  key={sIdx}
                  className={isUser ? "text-slate-50/95" : "text-zinc-200/90"}
                >
                  {renderMultilineText(seg.text, `n-${pIdx}-${sIdx}`)}
                </span>
              );
            })}
            {isStreaming && isLastParagraph && (
              <span className="ml-1 inline-block h-4 w-1.5 translate-y-0.5 rounded-full bg-accent-hover align-baseline animate-pulse" />
            )}
          </p>
        );
      })}
    </div>
  );
}
