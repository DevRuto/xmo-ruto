import type { ServerEvent } from "@xmo/shared";

export type Subscriber = (event: ServerEvent) => void;

export class EventBus {
  private subs = new Set<Subscriber>();

  subscribe(fn: Subscriber): () => void {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  }

  publish(event: ServerEvent): void {
    for (const fn of this.subs) {
      try {
        fn(event);
      } catch {
        // subscriber failures must not break publishers
      }
    }
  }
}
