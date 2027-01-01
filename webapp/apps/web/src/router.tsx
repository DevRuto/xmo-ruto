import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { normalizeSearch } from "@xmo/shared";
import { AppShell } from "./components/AppShell";
import { CollectionPage } from "./pages/CollectionPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { CreatorPage } from "./pages/CreatorPage";
import { CreatorsPage } from "./pages/CreatorsPage";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { MisakaPage } from "./pages/MisakaPage";
import { ReviewPage } from "./pages/ReviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShowPage } from "./pages/ShowPage";
import { ShowsPage } from "./pages/ShowsPage";
import { TagsPage } from "./pages/TagsPage";
import { TrashPage } from "./pages/TrashPage";
import { VideoPage } from "./pages/VideoPage";

const rootRoute = createRootRoute({
  component: AppShell,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomePage,
});

const libraryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/library",
  validateSearch: (search: Record<string, unknown>) => normalizeSearch(search),
  component: LibraryPage,
});

const videoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/videos/$id",
  component: VideoPage,
});

const reviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/review",
  component: ReviewPage,
});

const tagsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tags",
  component: TagsPage,
});

const creatorsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/creators",
  component: CreatorsPage,
});

const creatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/creators/$id",
  component: CreatorPage,
});

const collectionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/collections",
  component: CollectionsPage,
});

const collectionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/collections/$id",
  component: CollectionPage,
});

const showsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/shows",
  component: ShowsPage,
});

const showRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/shows/$id",
  component: ShowPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});

const trashRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/trash",
  component: TrashPage,
});

const misakaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/misaka",
  component: MisakaPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  libraryRoute,
  videoRoute,
  reviewRoute,
  tagsRoute,
  creatorsRoute,
  creatorRoute,
  collectionsRoute,
  collectionRoute,
  showsRoute,
  showRoute,
  settingsRoute,
  trashRoute,
  misakaRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
