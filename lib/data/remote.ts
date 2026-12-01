import { resolveClientTimezone } from "../timezone";
import { fetchWithTimeout } from "./fetch-timeout";
import type { DataApi } from "./api";
import type {
  DictionaryResult,
  HistoryEntry,
  HistoryPage,
  IntervalPreview,
  ReviewWithWord,
  SaveWordsResult,
  Settings,
  WordRecord,
  WordsPage,
} from "./types";
import type { SaveWordResult } from "./api";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** A slow network must fail fast instead of freezing the UI. */
const DEFAULT_TIMEOUT_MS = 6000;
// Dictionary lookups fan out to Wiktionary / Google Translate upstream.
const TRANSLATE_TIMEOUT_MS = 20000;

function timezone(): string {
  return resolveClientTimezone(undefined) ?? "UTC";
}

export function createRemoteData(fetchImpl: typeof fetch = fetch): DataApi {
  async function request<T>(
    url: string,
    init?: RequestInit,
    timeoutMs: number = DEFAULT_TIMEOUT_MS
  ): Promise<T> {
    const response = await fetchWithTimeout(
      url,
      {
        credentials: "same-origin",
        ...init,
      },
      timeoutMs,
      fetchImpl
    );
    if (!response.ok) {
      let message = `Request failed with ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // keep the status-based message
      }
      throw new ApiError(message, response.status);
    }
    return (await response.json()) as T;
  }

  function post<T>(url: string, body: unknown, timeoutMs?: number): Promise<T> {
    return request<T>(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      timeoutMs
    );
  }

  return {
    getWords({ limit, offset, sort }) {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
        sort,
      });
      return request<WordsPage>(`/api/words?${params.toString()}`);
    },

    async getDueReviews(limit) {
      return request<ReviewWithWord[]>(
        `/api/reviews?action=due&limit=${limit}`
      );
    },

    async getNewWords(limit) {
      return request<ReviewWithWord[]>(
        `/api/reviews?action=new&limit=${limit}`
      );
    },

    getStats() {
      return request("/api/reviews?action=stats");
    },

    getHistory({ limit, offset }) {
      return request<HistoryPage>(
        `/api/reviews?action=history&limit=${limit}&offset=${offset}`
      );
    },

    getWordHistory(wordId) {
      return request<HistoryEntry[]>(
        `/api/reviews?action=history&wordId=${wordId}`
      );
    },

    getSettings() {
      return request<Settings>("/api/settings");
    },

    getIntervals(wordId) {
      return request<IntervalPreview>(
        `/api/reviews?action=intervals&wordId=${wordId}`
      );
    },

    async submitReview({ wordId, rating }) {
      const response = await post<Record<string, unknown>>("/api/reviews", {
        wordId,
        rating,
        timezone: timezone(),
      });
      return { wordId, response };
    },

    async saveWord(input): Promise<SaveWordResult> {
      const response = await fetchWithTimeout(
        "/api/words",
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
        DEFAULT_TIMEOUT_MS
      );
      if (!response.ok) {
        let message = `Request failed with ${response.status}`;
        try {
          const body = (await response.json()) as { error?: string };
          if (body.error) message = body.error;
        } catch {
          // keep the status-based message
        }
        throw new ApiError(message, response.status);
      }
      const word = (await response.json()) as WordRecord;
      return { word, isNew: response.status === 201 };
    },

    translate({ word, sourceLanguage, targetLanguage }) {
      // The /api/translate route takes `sourceLang`/`targetLang` keys.
      return post<DictionaryResult>(
        "/api/translate",
        {
          word,
          sourceLang: sourceLanguage,
          targetLang: targetLanguage,
        },
        TRANSLATE_TIMEOUT_MS
      );
    },

    async saveWords(entries) {
      const result = await post<SaveWordsResult>("/api/words", entries);
      return {
        imported: result.imported,
        failed: result.failed,
        total: result.total,
        results: result.results ?? [],
      };
    },

    async setSettings(input) {
      return request<Settings>("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
    },
  };
}

export const remoteData: DataApi = createRemoteData();
