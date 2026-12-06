import { useCallback, useRef, useState } from "react";
import { apiErrorMessage } from "@/lib/apiError";

export function useBillingResource<T>(read: () => Promise<T>, fallback: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const request = useRef(0);

  const reload = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    try {
      const result = await read();
      if (result === undefined) throw new Error(fallback);
      if (request.current !== current) return;
      setData(result);
      setError("");
    } catch (failure) {
      if (request.current === current) setError(apiErrorMessage(failure, fallback));
    } finally {
      if (request.current === current) setLoading(false);
    }
  }, [fallback, read]);

  return { data, error, loading, reload, ready: data !== undefined && !loading && !error };
}
