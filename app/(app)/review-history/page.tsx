"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useData } from "@/lib/data/use-data";
import type { HistoryEntry } from "@/lib/data/types";

const ITEMS_PER_PAGE = 30;

type RatingLabel = Record<number, { label: string; color: string }>;

// Stored ratings use the SM-2 scale (parseRating / RATING_TO_SM2_SCALE):
// again=0, hard=3, good=4, easy=5 — same names as ReviewSession's buttons.
const RATING_LABELS: RatingLabel = {
  0: { label: "Again", color: "text-red-600 dark:text-red-400" },
  3: { label: "Hard", color: "text-orange-600 dark:text-orange-400" },
  4: { label: "Good", color: "text-blue-600 dark:text-blue-400" },
  5: { label: "Easy", color: "text-green-600 dark:text-green-400" },
};



function SkeletonCard() {
  return (
    <Card variant="outlined" className="animate-pulse p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-3/4" />
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2 mt-1" />
        </div>
        <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-20 shrink-0" />
      </div>
      <div className="mt-2 flex flex-wrap gap-3">
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-32" />
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-24" />
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-20" />
      </div>
    </Card>
  );
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const ratingInfo = RATING_LABELS[entry.rating] || RATING_LABELS[0];
  const isFsrs = entry.algorithm === "fsrs" && entry.snapshot;
  return (
    <tr
      key={entry.uuid ?? entry.id}
      className="border-b border-gray-100 dark:border-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
    >
      <td className="p-1 font-medium text-gray-900 dark:text-white whitespace-nowrap">{entry.word}</td>
      <td className="p-1 text-gray-600 dark:text-gray-300 max-w-xs wrap-break-word whitespace-normal">{entry.translation}</td>
      <td className="p-1 whitespace-nowrap"><span className={`font-medium ${ratingInfo.color}`}>{ratingInfo.label}</span></td>
      <td className="p-1 text-gray-600 dark:text-gray-300 whitespace-nowrap">
        {isFsrs ? (
          <>
            S {entry.snapshot!.before.stability.toFixed(1)}→{entry.snapshot!.after.stability.toFixed(1)} · D{" "}
            {entry.snapshot!.before.difficulty.toFixed(1)}→{entry.snapshot!.after.difficulty.toFixed(1)}
          </>
        ) : (
          <>
            {entry.previousEaseFactor.toFixed(2)} →{" "}
            {entry.newEaseFactor.toFixed(2)}
          </>
        )}
      </td>
      <td className="p-1 text-gray-600 dark:text-gray-300 whitespace-nowrap">{entry.newInterval} day{entry.newInterval !== 1 ? "s" : ""}</td>
      <td className="p-1 text-gray-600 dark:text-gray-300 whitespace-nowrap">{entry.newRepetitions}</td>
      <td className="p-1 text-sm text-gray-400 dark:text-gray-500 whitespace-nowrap">{new Date(entry.reviewedAt).toLocaleString()}</td>
    </tr>
  );
}

function HistoryCard({ entry }: { entry: HistoryEntry }) {
  const ratingInfo = RATING_LABELS[entry.rating] || RATING_LABELS[0];
  const isFsrs = entry.algorithm === "fsrs" && entry.snapshot;
  return (
    <Card key={entry.uuid ?? entry.id} variant="outlined" className="p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-gray-900 dark:text-white truncate">{entry.word}</p>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">{entry.translation}</p>
        </div>
        <span className={`font-medium ${ratingInfo.color} whitespace-nowrap shrink-0`}>{ratingInfo.label}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
        <span>{new Date(entry.reviewedAt).toLocaleString()}</span>
        <span>Interval: {entry.newInterval} day{entry.newInterval !== 1 ? "s" : ""}</span>
        <span>Reps: {entry.newRepetitions}</span>
        {isFsrs ? (
          <span>
            S {entry.snapshot!.before.stability.toFixed(1)}→{entry.snapshot!.after.stability.toFixed(1)} · D {entry.snapshot!.before.difficulty.toFixed(1)}→{entry.snapshot!.after.difficulty.toFixed(1)}
          </span>
        ) : (
          <span>Ease {entry.previousEaseFactor.toFixed(2)}→{entry.newEaseFactor.toFixed(2)}</span>
        )}
      </div>
    </Card>
  );
}

function EmptyState({ debouncedSearch }: { debouncedSearch: string }) {
  return (
    <Card variant="outlined" className="col-span-full">
      <CardContent className="py-12 text-center">
        <p className="text-gray-500 dark:text-gray-400">
          {debouncedSearch
            ? `No results for "${debouncedSearch}". Try a different search.`
            : "No review history yet. Start reviewing words to build your history!"}
        </p>
      </CardContent>
    </Card>
  );
}

function LoadMoreTrigger({ hasMore, loadingMore, onClick }: { hasMore: boolean; loadingMore: boolean; onClick: () => void }) {
  if (!hasMore) return null;
  return (
    <div className="col-span-full flex justify-center py-8">
      <div className="flex items-center space-x-2">
        <div className="w-3 h-3 bg-blue-600 rounded-full animate-pulse" />
        <span className="text-sm text-gray-600 dark:text-gray-400">Loading more history...</span>
      </div>
      <Button variant="outline" className="ml-4" onClick={onClick} disabled={loadingMore}>
        Load More
      </Button>
    </div>
  );
}

export default function ReviewHistoryPage() {
  const data = useData();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const observerRef = useRef<HTMLDivElement>(null);

  const fetchHistory = useCallback(
    async (nextOffset: number = 0, append: boolean = false) => {
      if (append) {
        setLoadingMore(true);
      }

      try {
        const page = await data.getHistory({
          limit: ITEMS_PER_PAGE,
          offset: nextOffset,
        });
        setHistory((prev) =>
          append ? [...prev, ...page.history] : page.history
        );
        setHasMore(page.hasMore);
        setOffset(page.offset + page.history.length);
        setError(null);
      } catch (err) {
        console.error("Fetch review history error:", err);
        setError(
          err instanceof Error ? err.message : "Failed to load review history"
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [data]
  );

  useEffect(() => {
    // Initial fetch on mount. fetchHistory sets loading state synchronously on
    // its `append` path, which the react-hooks lint rule flags; the initial
    // request intentionally starts before first paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchHistory(0, false);
  }, [fetchHistory]);

  // Debounce search input
  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timeout);
  }, [search]);

  const handleLoadMore = useCallback(() => {
    if (hasMore && !loading && !loadingMore && !error) {
      fetchHistory(offset, true);
    }
  }, [hasMore, loading, loadingMore, error, offset, fetchHistory]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          handleLoadMore();
        }
      },
      { threshold: 0.1 }
    );

    if (observerRef.current) {
      observer.observe(observerRef.current);
    }

    return () => observer.disconnect();
  }, [handleLoadMore]);

  // Client-side search filtering
  const filteredHistory = useMemo(() => {
    if (!debouncedSearch) return history;
    const query = debouncedSearch.toLowerCase();
    return history.filter(
      (e) => e.word.toLowerCase().includes(query) || e.translation.toLowerCase().includes(query)
    );
  }, [history, debouncedSearch]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">Review History</h1>
          <p className="text-gray-600 dark:text-gray-400">Your spaced repetition review history</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 min-h-[calc(100vh-300px)]">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">Review History</h1>
          <p className="text-gray-600 dark:text-gray-400">Your spaced repetition review history</p>
        </div>

        <div className="w-full sm:w-64">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by word or translation..."
            label="Search History"
            className="w-full"
          />
        </div>
      </div>

      {error && (
        <Card variant="destructive" className="mb-4">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                fetchHistory(history.length > 0 ? offset : 0, history.length > 0);
              }}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      )}

      {filteredHistory.length === 0 ? (
        !error && <EmptyState debouncedSearch={debouncedSearch} />
      ) : (
        <>
          {/* Mobile: Card layout */}
          <div className="md:hidden space-y-3">
            {filteredHistory.map((entry) => <HistoryCard key={entry.uuid ?? entry.id} entry={entry} />)}
          </div>

          {/* Desktop: Table layout */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Word</th>
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Translation</th>
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Rating</th>
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Ease / Memory</th>
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Interval</th>
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Reps</th>
                  <th className="p-1 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">Reviewed At</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.map((entry) => <HistoryRow key={entry.uuid ?? entry.id} entry={entry} />)}
              </tbody>
            </table>
          </div>

          <LoadMoreTrigger hasMore={hasMore} loadingMore={loadingMore} onClick={handleLoadMore} />
        </>
      )}

      <div ref={observerRef} className="h-10" />
    </div>
  );
}