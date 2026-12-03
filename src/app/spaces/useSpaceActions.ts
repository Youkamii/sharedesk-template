import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createApiJson } from "@/lib/client/api-json";
import { translate, type Locale } from "@/lib/i18n";

export function useSpaceActions(locale: Locale) {
  const router = useRouter();
  const t = useCallback(
    (text: string, vars?: Record<string, string | number>) =>
      translate(locale, text, vars),
    [locale],
  );

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apiJson = useMemo(
    () => createApiJson({
      translate: t,
      onUnauthorized: () => router.replace("/"),
      onForbidden: () => router.refresh(),
    }),
    [router, t],
  );

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : t("요청에 실패했습니다"),
        );
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  return { router, t, apiJson, run, busy, error };
}

export type SpaceActions = Pick<
  ReturnType<typeof useSpaceActions>,
  "t" | "apiJson" | "run" | "busy"
>;
