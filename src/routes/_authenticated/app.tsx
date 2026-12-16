import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
  useParams,
  useRouterState,
} from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDisplayName } from "@/hooks/useDisplayName";
import { CONTACT_DEVELOPER_HREF } from "@/lib/support";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/app")({
  component: AppShell,
});

type Conv = { id: string; title: string; updated_at: string; archived: boolean };

function groupConversations(list: Conv[]) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86400000;
  const groups: Record<string, Conv[]> = {
    Today: [],
    Yesterday: [],
    "Previous 7 days": [],
    Older: [],
  };
  for (const c of list) {
    const t = new Date(c.updated_at).getTime();
    const key =
      t >= startOfToday.getTime()
        ? "Today"
        : t >= startOfToday.getTime() - day
          ? "Yesterday"
          : t >= startOfToday.getTime() - 7 * day
            ? "Previous 7 days"
            : "Older";
    groups[key]!.push(c);
  }
  return Object.entries(groups).filter(([, items]) => items.length > 0);
}

function useAvatarUrl() {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const meta = data.user?.user_metadata as
        { avatar_url?: string; picture?: string } | undefined;
      setUrl(meta?.avatar_url ?? meta?.picture ?? null);
    });
  }, []);
  return url;
}

function Avatar({ initial, url }: { initial: string; url: string | null }) {
  return url ? (
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      className="size-8 shrink-0 rounded-full object-cover"
    />
  ) : (
    <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-secondary text-sm font-medium text-foreground shadow-xs">
      {initial}
    </span>
  );
}

function ConversationRow({
  conv,
  isActive,
  onNavigate,
  onRename,
  onToggleArchive,
  onRequestDelete,
}: {
  conv: Conv;
  isActive: boolean;
  onNavigate: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onToggleArchive: (conv: Conv) => void;
  onRequestDelete: (conv: Conv) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(conv.title);
  const [savingRename, setSavingRename] = useState(false);

  async function submitRename() {
    const trimmed = draftTitle.trim();
    if (!trimmed || trimmed === conv.title) {
      setDraftTitle(conv.title);
      setRenaming(false);
      return;
    }
    setSavingRename(true);
    try {
      await onRename(conv.id, trimmed);
      setRenaming(false);
    } finally {
      setSavingRename(false);
    }
  }

  if (renaming) {
    return (
      <div className="flex items-center gap-1 rounded-lg bg-sidebar-accent px-2 py-1">
        <input
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submitRename();
            } else if (e.key === "Escape") {
              setDraftTitle(conv.title);
              setRenaming(false);
            }
          }}
          disabled={savingRename}
          autoFocus
          aria-label="Rename conversation"
          className="min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground outline-none"
        />
        <button
          type="button"
          onClick={() => void submitRename()}
          disabled={savingRename}
          aria-label="Save title"
          className="grid size-6 shrink-0 place-items-center rounded text-foreground hover:bg-background/40"
        >
          <Check className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setDraftTitle(conv.title);
            setRenaming(false);
          }}
          disabled={savingRename}
          aria-label="Cancel rename"
          className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-background/40 hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group relative flex items-center rounded-lg border transition-all",
        isActive
          ? "border-border bg-sidebar-accent shadow-quiet"
          : "border-transparent hover:bg-sidebar-accent/55",
      )}
    >
      <Link
        to="/app/chat/$conversationId"
        params={{ conversationId: conv.id }}
        onClick={onNavigate}
        className={cn(
          "min-w-0 flex-1 truncate py-1.5 pl-3 pr-1 text-sm text-sidebar-foreground transition-colors group-hover:text-foreground",
          isActive && "font-medium text-sidebar-accent-foreground",
        )}
      >
        {conv.title}
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Conversation options for ${conv.title}`}
            title="Conversation options"
            className={cn(
              "mr-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-all hover:bg-secondary/80 hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100",
              isActive ? "opacity-90" : "opacity-75 lg:opacity-45 lg:group-hover:opacity-100",
            )}
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          side="bottom"
          className="w-44 rounded-xl border border-border bg-popover/92 p-1 backdrop-blur-xl shadow-lift"
        >
          <DropdownMenuItem
            className="gap-2.5 rounded-lg py-2 text-sm"
            onSelect={() => {
              setDraftTitle(conv.title);
              setRenaming(true);
            }}
          >
            <Pencil className="size-3.5" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-2.5 rounded-lg py-2 text-sm"
            onSelect={() => onToggleArchive(conv)}
          >
            {conv.archived ? (
              <>
                <ArchiveRestore className="size-3.5" />
                Restore
              </>
            ) : (
              <>
                <Archive className="size-3.5" />
                Archive
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2.5 rounded-lg py-2 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive"
            onSelect={() => onRequestDelete(conv)}
          >
            <Trash2 className="size-3.5" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function SidebarBody({
  onNavigate,
  onSignOut,
  collapsed = false,
  onToggleCollapse,
}: {
  onNavigate: () => void;
  onSignOut: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const params = useParams({ strict: false }) as { conversationId?: string };
  const { firstName, initial } = useDisplayName();
  const avatarUrl = useAvatarUrl();
  const [searchOpen, setSearchOpen] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Conv | null>(null);

  const conversations = useQuery({
    queryKey: ["conversations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select("id, title, updated_at, interaction_mode, archived")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data as Conv[];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error("Please sign in again.");
      const { data, error } = await supabase
        .from("conversations")
        .insert({ user_id: userId, title: "New conversation" })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      onNavigate();
      navigate({ to: "/app/chat/$conversationId", params: { conversationId: id } });
    },
    onError: () => toast.error("Could not start a new conversation."),
  });

  const renameMutation = useMutation({
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      const { error } = await supabase.from("conversations").update({ title }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: async (_data, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["conversation", id] }),
      ]);
      toast.success("Conversation renamed.");
    },
    onError: () => toast.error("Could not rename conversation."),
  });

  const archiveMutation = useMutation({
    mutationFn: async (conv: Conv) => {
      const { error } = await supabase
        .from("conversations")
        .update({ archived: !conv.archived })
        .eq("id", conv.id);
      if (error) throw error;
      return conv;
    },
    onSuccess: async (conv) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["conversation", conv.id] }),
      ]);
      toast.success(conv.archived ? "Conversation restored." : "Conversation archived.");
      if (!conv.archived && params.conversationId === conv.id) {
        navigate({ to: "/app" });
      }
    },
    onError: () => toast.error("Could not update archive status."),
  });

  const deleteMutation = useMutation({
    mutationFn: async (conv: Conv) => {
      const { error } = await supabase.from("conversations").delete().eq("id", conv.id);
      if (error) throw error;
      return conv;
    },
    onSuccess: async (conv) => {
      setDeleteTarget(null);
      queryClient.removeQueries({ queryKey: ["conversation", conv.id] });
      queryClient.removeQueries({ queryKey: ["messages", conv.id] });
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      toast.success("Conversation deleted.");
      if (params.conversationId === conv.id) {
        onNavigate();
        navigate({ to: "/app" });
      }
    },
    onError: () => toast.error("Could not delete conversation."),
  });

  const q = search.trim().toLowerCase();
  const filtered = (conversations.data ?? []).filter((c) => c.title.toLowerCase().includes(q));
  const activeFiltered = filtered.filter((c) => !c.archived);
  const archivedFiltered = filtered.filter((c) => c.archived);
  const grouped = groupConversations(activeFiltered);

  const menuItem = "gap-2.5 py-2 text-sm";

  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex items-center pt-4",
          collapsed ? "flex-col gap-3 px-2" : "justify-between px-4",
        )}
      >
        {!collapsed && (
          <Link to="/app" onClick={onNavigate} className="block px-2">
            <Wordmark />
          </Link>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" strokeWidth={1.6} />
            ) : (
              <PanelLeftClose className="size-4" strokeWidth={1.6} />
            )}
          </button>
        )}
      </div>

      {collapsed ? (
        <div className="flex flex-1 flex-col items-center gap-2 px-2 pt-4">
          <button
            type="button"
            onClick={() => create.mutate()}
            disabled={create.isPending}
            aria-label="New conversation"
            title="New conversation"
            className="grid size-9 place-items-center rounded-lg text-foreground transition-colors hover:bg-sidebar-accent"
          >
            <Plus className="size-4" strokeWidth={1.7} />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true);
              onToggleCollapse?.();
            }}
            aria-label="Search conversations"
            title="Search conversations"
            className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <Search className="size-4" strokeWidth={1.7} />
          </button>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => create.mutate()}
              disabled={create.isPending}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-sidebar-accent disabled:opacity-60"
            >
              <Plus className="size-4" strokeWidth={1.7} />
              New conversation
            </button>
            <div className="relative px-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus={searchOpen}
                placeholder="Search conversations"
                aria-label="Search conversations"
                className="h-8 bg-transparent pl-8 text-sm"
              />
            </div>

            <div className="pt-2">
              {conversations.isLoading && (
                <p className="px-3 text-xs text-muted-foreground">Loading…</p>
              )}
              {!conversations.isLoading &&
                activeFiltered.length === 0 &&
                archivedFiltered.length === 0 && (
                  <p className="px-3 text-xs text-muted-foreground">
                    {q ? "No matching conversations." : "No conversations yet."}
                  </p>
                )}
              {grouped.map(([label, items]) => (
                <div key={label} className="mb-3">
                  <p className="px-3 pb-1 text-[11px] font-medium text-muted-foreground">{label}</p>
                  <div className="space-y-0.5">
                    {items.map((c) => (
                      <ConversationRow
                        key={c.id}
                        conv={c}
                        isActive={params.conversationId === c.id}
                        onNavigate={onNavigate}
                        onRename={(id, title) => renameMutation.mutateAsync({ id, title })}
                        onToggleArchive={(conv) => archiveMutation.mutate(conv)}
                        onRequestDelete={(conv) => setDeleteTarget(conv)}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {archivedFiltered.length > 0 && (
                <div className="mt-4 border-t border-sidebar-border/60 pt-2">
                  <button
                    type="button"
                    onClick={() => setArchivedOpen((v) => !v)}
                    className="flex w-full items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {archivedOpen || q.length > 0 ? (
                      <ChevronDown className="size-3.5" />
                    ) : (
                      <ChevronRight className="size-3.5" />
                    )}
                    Archived ({archivedFiltered.length})
                  </button>
                  {(archivedOpen || q.length > 0) && (
                    <div className="mt-1 space-y-0.5">
                      {archivedFiltered.map((c) => (
                        <ConversationRow
                          key={c.id}
                          conv={c}
                          isActive={params.conversationId === c.id}
                          onNavigate={onNavigate}
                          onRename={(id, title) => renameMutation.mutateAsync({ id, title })}
                          onToggleArchive={(conv) => archiveMutation.mutate(conv)}
                          onRequestDelete={(conv) => setDeleteTarget(conv)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={cn("border-t border-sidebar-border", collapsed ? "p-2" : "p-3")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className={cn(
                "flex w-full items-center gap-3 rounded-lg py-2 text-left transition-colors hover:bg-sidebar-accent",
                collapsed ? "justify-center px-0" : "px-2",
              )}
            >
              <Avatar initial={initial} url={avatarUrl} />
              <span className={cn("min-w-0", collapsed && "sr-only")}>
                <span className="block truncate text-sm font-medium text-foreground">
                  {firstName ?? "Account"}
                </span>
                <span className="block text-[11px] text-muted-foreground">Account</span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <div className="flex items-center gap-3 px-2 py-2">
              <Avatar initial={initial} url={avatarUrl} />
              <span>
                <span className="block text-sm font-medium">{firstName ?? "Account"}</span>
                <span className="block text-[11px] text-muted-foreground">Account</span>
              </span>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className={menuItem}>
              <Link to="/app/settings" onClick={onNavigate}>
                <UserRound className="size-4" />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <Link to="/app/personalization" onClick={onNavigate}>
                <SlidersHorizontal className="size-4" />
                Personalization
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <Link to="/app/memory" onClick={onNavigate}>
                <Brain className="size-4" />
                Memory
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <Link to="/app/safety" onClick={onNavigate}>
                <LifeBuoy className="size-4" />
                Safety Centre
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <Link to="/app/settings" onClick={onNavigate}>
                <Settings className="size-4" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className={menuItem}>
              <Link to="/how-it-works" onClick={onNavigate}>
                <HelpCircle className="size-4" />
                Help & Support
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={menuItem}>
              <a href={CONTACT_DEVELOPER_HREF} onClick={onNavigate}>
                <Mail className="size-4" />
                Contact developer
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem className={menuItem} onSelect={onSignOut}>
              <LogOut className="size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes &ldquo;{deleteTarget?.title}&rdquo; and all of its messages.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) deleteMutation.mutate(deleteTarget);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem("emotionala-sidebar") === "collapsed");
  }, []);
  function toggleCollapse() {
    setCollapsed((current) => {
      localStorage.setItem("emotionala-sidebar", current ? "expanded" : "collapsed");
      return !current;
    });
  }
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isChatRoute = useRouterState({
    select: (state) => state.location.pathname.startsWith("/app/chat"),
  });

  async function handleSignOut() {
    setMenuOpen(false);
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <aside
        className={cn(
          "hidden h-screen shrink-0 border-r border-sidebar-border bg-sidebar backdrop-blur-2xl dark:shadow-[inset_-1px_0_0_rgba(156,181,201,0.08)] transition-[width] duration-200 lg:block",
          collapsed ? "w-14" : "w-64",
        )}
      >
        <SidebarBody
          onNavigate={() => {}}
          onSignOut={handleSignOut}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapse}
        />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="left"
          className="w-72 border-sidebar-border bg-sidebar/80 p-0 backdrop-blur-2xl"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody onNavigate={() => setMenuOpen(false)} onSignOut={handleSignOut} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/50 px-4 py-3 backdrop-blur-2xl dark:shadow-[inset_0_-1px_0_rgba(156,181,201,0.08)] lg:justify-end lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
              className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground"
            >
              <Menu className="size-4" />
            </button>
            <Wordmark compact />
          </div>
          <ThemeToggle />
        </header>

        <main
          className={cn(
            "min-h-0 flex-1",
            isChatRoute ? "flex flex-col overflow-hidden" : "overflow-y-auto px-4 py-8 lg:px-8",
          )}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
