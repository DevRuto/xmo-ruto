import { useQueryClient } from "@tanstack/react-query";
import type { JobDto, ServerEvent } from "@xmo/shared";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

interface EventsState {
  activeJob: JobDto | null;
  activeJobs: JobDto[];
  connected: boolean;
  lastLibraryEvent: number;
}

const EventsContext = createContext<EventsState>({
  activeJob: null,
  activeJobs: [],
  connected: false,
  lastLibraryEvent: 0,
});

export function useEventsState(): EventsState {
  return useContext(EventsContext);
}

const LIBRARY_KEYS = [
  "videos",
  "video",
  "tags",
  "creators",
  "collections",
  "collection",
  "savedFilters",
  "roots",
  "folders",
  "similar",
  "stats",
  "pending",
  "trash",
  "misaka",
];

export function EventsProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [activeJobs, setActiveJobs] = useState<JobDto[]>([]);
  const [connected, setConnected] = useState(false);
  const [lastLibraryEvent, setLastLibraryEvent] = useState(0);

  const invalidateLibrary = () => {
    void qc.invalidateQueries({
      predicate: (query) => LIBRARY_KEYS.includes(String(query.queryKey[0])),
    });
  };

  useEffect(() => {
    const es = new EventSource("/api/events");

    const syncState = () => {
      void fetch("/api/health")
        .then((res) => (res.ok ? res.json() : null))
        .then((health) => {
          if (health && typeof health === "object") {
            const jobs = Array.isArray(health.activeJobs)
              ? health.activeJobs
              : health.activeJob
                ? [health.activeJob]
                : [];
            setActiveJobs(jobs);
          }
        })
        .catch(() => {});
      void qc.invalidateQueries({ queryKey: ["jobs"] });
      void qc.invalidateQueries({ queryKey: ["misaka"] });
    };

    es.onopen = () => {
      setConnected(true);
    };
    es.onerror = () => {
      setConnected(false);
    };
    es.onmessage = (evt) => {
      let event: ServerEvent;
      try {
        event = JSON.parse(evt.data) as ServerEvent;
      } catch {
        return;
      }
      if (event.type === "hello") {
        setConnected(true);
        syncState();
        return;
      }
      if ((event.type === "job" || event.type === "job.done") && event.job) {
        const job = event.job;
        if (job.status === "running" || job.status === "queued") {
          setActiveJobs((prev) => {
            const next = prev.filter((item) => item.id !== job.id);
            next.push(job);
            return next.sort((a, b) => a.id - b.id);
          });
        } else {
          setActiveJobs((prev) => prev.filter((item) => item.id !== job.id));
        }
        void qc.invalidateQueries({ queryKey: ["jobs"] });
        void qc.invalidateQueries({ queryKey: ["misaka"] });
        if (event.type === "job.done") {
          invalidateLibrary();
          void qc.invalidateQueries({ queryKey: ["health"] });
        }
      } else if (event.type === "library") {
        setLastLibraryEvent(Date.now());
        invalidateLibrary();
      }
    };
    return () => {
      es.close();
    };
  }, [qc]);

  return (
    <EventsContext.Provider
      value={{ activeJob: activeJobs[0] ?? null, activeJobs, connected, lastLibraryEvent }}
    >
      {children}
    </EventsContext.Provider>
  );
}
