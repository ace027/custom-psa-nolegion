import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Field, SlaBadge } from "../ui";
import ConfirmInline from "./ConfirmInline";
import DataTable, { Column, Sort } from "./DataTable";
import FilePicker from "./FilePicker";
import FilterBar from "./FilterBar";
import PageHeader from "./PageHeader";
import PercentInput, { parseBp } from "./PercentInput";
import SettingsList from "./SettingsList";
import SaveStatus from "./SaveStatus";
import { EmptyState, ErrorState, Skeleton } from "./States";
import StatusBadge from "./StatusBadge";
import { ToastProvider, useToast } from "./Toast";
import useUrlState from "./useUrlState";

afterEach(() => vi.useRealTimers());

describe("PageHeader", () => {
  it("renders title, subtitle, breadcrumb and actions", () => {
    render(<PageHeader title="Tickets" subtitle="12 open" breadcrumb={<a href="/">Home</a>} actions={<button>New ticket</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "Tickets" })).toBeInTheDocument();
    expect(screen.getByText("12 open")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("Home");
    expect(screen.getByRole("button", { name: "New ticket" })).toBeInTheDocument();
  });
});

type Row = { id: number; name: string; hours: number };
const cols: Column<Row>[] = [
  { key: "name", header: "Name", cell: (r) => r.name, sortable: true },
  { key: "hours", header: "Hours", cell: (r) => r.hours, numeric: true, sortable: true },
];
const rows: Row[] = [
  { id: 1, name: "Alpha", hours: 2 },
  { id: 2, name: "Beta", hours: 10 },
];

describe("DataTable", () => {
  it("renders rows with a caption, sticky first column and right-aligned numbers", () => {
    render(<DataTable columns={cols} rows={rows} rowKey={(r) => r.id} caption="Entries" />);
    const table = screen.getByRole("table", { name: "Entries" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    const alpha = screen.getByText("Alpha");
    expect(alpha).toHaveClass("sticky", "left-0", "truncate");
    expect(alpha).toHaveAttribute("title", "Alpha");
    expect(screen.getByText("10")).toHaveClass("text-right", "tabular-nums");
  });

  it("sort click calls onSort and headers carry aria-sort", () => {
    const onSort = vi.fn();
    const sort: Sort = { key: "name", dir: "asc" };
    render(<DataTable columns={cols} rows={rows} rowKey={(r) => r.id} caption="Entries" sort={sort} onSort={onSort} />);
    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("columnheader", { name: "Hours" })).toHaveAttribute("aria-sort", "none");
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    expect(onSort).toHaveBeenLastCalledWith({ key: "name", dir: "desc" });
    fireEvent.click(screen.getByRole("button", { name: "Hours" }));
    expect(onSort).toHaveBeenLastCalledWith({ key: "hours", dir: "asc" });
  });

  it("loading shows 5 skeleton rows and no empty text", () => {
    const { container } = render(<DataTable columns={cols} rows={[]} loading rowKey={(r) => r.id} caption="Entries" empty="No entries." />);
    expect(screen.queryByText("No entries.")).not.toBeInTheDocument();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(5);
  });

  it("zero rows, not loading, shows the empty message once and no table", () => {
    render(<DataTable columns={cols} rows={[]} rowKey={(r) => r.id} caption="Entries" empty="No entries." />);
    expect(screen.getAllByText("No entries.")).toHaveLength(1);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

function UrlProbe() {
  const [v, set, reset] = useUrlState({ q: "", page: 1, mine: false });
  const loc = useLocation();
  const nav = useNavigationType();
  return (
    <div>
      <output data-testid="values">{JSON.stringify(v)}</output>
      <output data-testid="search">{loc.search}</output>
      <output data-testid="nav">{nav}</output>
      <button onClick={() => set({ q: "vpn", page: 2, mine: true })}>set</button>
      <button onClick={() => set({ page: 3 }, { replace: false })}>push</button>
      <button onClick={() => set({ page: 1 })}>default</button>
      <button onClick={reset}>reset</button>
    </div>
  );
}

describe("useUrlState", () => {
  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <UrlProbe />
      </MemoryRouter>,
    );
  const values = () => JSON.parse(screen.getByTestId("values").textContent!);
  const search = () => screen.getByTestId("search").textContent;

  it("parses by the default's type and keeps unknown params", () => {
    renderAt("/?page=4&mine=true&tab=notes");
    expect(values()).toEqual({ q: "", page: 4, mine: true });
    fireEvent.click(screen.getByText("set"));
    expect(values()).toEqual({ q: "vpn", page: 2, mine: true });
    expect(new URLSearchParams(search()!).get("tab")).toBe("notes");
  });

  it("set replaces history by default and pushes on request", () => {
    renderAt("/");
    fireEvent.click(screen.getByText("set"));
    expect(screen.getByTestId("nav")).toHaveTextContent("REPLACE");
    fireEvent.click(screen.getByText("push"));
    expect(screen.getByTestId("nav")).toHaveTextContent("PUSH");
    expect(values().page).toBe(3);
  });

  it("omits defaults from the URL and reset clears only its own keys", () => {
    renderAt("/?tab=notes");
    fireEvent.click(screen.getByText("set"));
    fireEvent.click(screen.getByText("default"));
    expect(search()).toBe("?tab=notes&q=vpn&mine=true");
    fireEvent.click(screen.getByText("reset"));
    expect(search()).toBe("?tab=notes");
    expect(values()).toEqual({ q: "", page: 1, mine: false });
  });
});

describe("FilterBar", () => {
  it("shows the count on the phone toggle and Reset only when filters are active", () => {
    const onReset = vi.fn();
    const { rerender } = render(<FilterBar activeCount={2} onReset={onReset}><select aria-label="Status" /></FilterBar>);
    const toggle = screen.getByRole("button", { name: "Filters (2)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(onReset).toHaveBeenCalled();
    rerender(<FilterBar activeCount={0} onReset={onReset}><select aria-label="Status" /></FilterBar>);
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });
});

describe("States", () => {
  it("Skeleton announces loading; EmptyState shows a line and action; ErrorState retries", () => {
    const onRetry = vi.fn();
    render(
      <>
        <Skeleton lines={2} />
        <EmptyState message="No tickets yet." action={<button>New ticket</button>} />
        <ErrorState error={new Error("Server down")} onRetry={onRetry} />
      </>,
    );
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.getByText("No tickets yet.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Server down");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("ConfirmInline", () => {
  it("focuses Cancel, and calls confirm or cancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmInline prompt="Void 60 min on #10012? This cannot be undone." confirmLabel="Void" danger onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByText(/Void 60 min on #10012/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Void" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

function ToastTrigger({ undo }: { undo: () => void }) {
  const showToast = useToast();
  return <button onClick={() => showToast({ message: "Entry deleted", undo })}>delete</button>;
}

describe("Toast", () => {
  it("shows the message in a polite live region and runs undo", () => {
    const undo = vi.fn();
    render(<ToastProvider><ToastTrigger undo={undo} /></ToastProvider>);
    fireEvent.click(screen.getByText("delete"));
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Entry deleted");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Entry deleted")).not.toBeInTheDocument();
  });

  it("closes by itself", () => {
    vi.useFakeTimers();
    render(<ToastProvider><ToastTrigger undo={() => {}} /></ToastProvider>);
    fireEvent.click(screen.getByText("delete"));
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.queryByText("Entry deleted")).not.toBeInTheDocument();
  });
});

describe("SaveStatus", () => {
  it("shows saving, saved (fading after 2 s) and error with the reason", () => {
    vi.useFakeTimers();
    const { rerender } = render(<SaveStatus state="idle" />);
    expect(screen.getByRole("status")).toHaveTextContent("");
    rerender(<SaveStatus state="saving" />);
    expect(screen.getByRole("status")).toHaveTextContent("Saving…");
    rerender(<SaveStatus state="saved" />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(screen.getByRole("status")).toHaveClass("opacity-100");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("status")).toHaveClass("opacity-0");
    rerender(<SaveStatus state="error" error={new Error("Network down")} />);
    expect(screen.getByRole("status")).toHaveTextContent("Could not save: Network down");
  });
});

describe("StatusBadge and SlaBadge", () => {
  it("renders tones and maps SLA states", () => {
    render(
      <>
        <StatusBadge tone="info">In progress</StatusBadge>
        <SlaBadge state="breached" />
        <SlaBadge state="at_risk" />
        <SlaBadge state="none" />
      </>,
    );
    expect(screen.getByText("In progress")).toHaveClass("bg-blue-100");
    expect(screen.getByText("SLA breached")).toHaveClass("bg-red-100");
    expect(screen.getByText("SLA at risk")).toHaveClass("bg-amber-100");
  });
});

describe("Field", () => {
  it("marks required and shows hint and error under the control", () => {
    render(
      <Field label="Title" required hint="Short summary" error="Title is required">
        <input />
      </Field>,
    );
    const input = screen.getByLabelText(/Title/);
    expect(input).toHaveAttribute("aria-required", "true");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Short summary Title is required");
    expect(screen.getByText("(required)")).toHaveClass("sr-only");
  });
});

function PickerHarness({ maxBytes = 1024 }: { maxBytes?: number }) {
  const [file, setFile] = useState<File | null>(null);
  return <FilePicker accept="image/*,application/pdf" maxBytes={maxBytes} value={file} onChange={setFile} />;
}
const fileOf = (name: string, type: string, size: number) => new File([new Uint8Array(size)], name, { type });

describe("FilePicker", () => {
  const choose = (f: File) => fireEvent.change(screen.getByTestId("file-input"), { target: { files: [f] } });

  it("accepts a file, shows name and size, and Remove clears it", () => {
    render(<PickerHarness />);
    expect(screen.getByRole("button", { name: "Add receipt photo or file" })).toBeInTheDocument();
    choose(fileOf("receipt.png", "image/png", 500));
    expect(screen.getByText("receipt.png")).toBeInTheDocument();
    expect(screen.getByText("500 B")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("receipt.png")).not.toBeInTheDocument();
  });

  it("rejects a file over the size limit", () => {
    render(<PickerHarness maxBytes={1024} />);
    choose(fileOf("big.pdf", "application/pdf", 2048));
    expect(screen.getByRole("alert")).toHaveTextContent("big.pdf is too large (2 KB). The limit is 1 KB.");
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("rejects the wrong type", () => {
    render(<PickerHarness />);
    choose(fileOf("notes.txt", "text/plain", 10));
    expect(screen.getByRole("alert")).toHaveTextContent("notes.txt is not an accepted file type");
  });

  it("offers the camera on coarse pointers", () => {
    const mm = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal("matchMedia", mm);
    render(<PickerHarness />);
    expect(screen.getByRole("button", { name: "Take photo or choose file" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("PageHeader tabs", () => {
  const tabs = [
    { label: "Purchase orders", to: "/procurement" },
    { label: "Vendors", to: "/procurement/vendors" },
  ];
  const at = (path: string) =>
    render(<MemoryRouter initialEntries={[path]}><PageHeader title="Vendors" tabs={tabs} /></MemoryRouter>);

  it("renders one flat row of links and marks only the current page", () => {
    at("/procurement/vendors");
    const nav = screen.getByRole("navigation", { name: "Page sections" });
    expect(within(nav).getAllByRole("link")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Vendors" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Purchase orders" })).not.toHaveAttribute("aria-current");
  });

  it("shows a labelled select that navigates at phone width", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    try {
      at("/procurement");
      const select = screen.getByRole("combobox", { name: "Page" });
      expect(select).toHaveValue("/procurement");
      fireEvent.change(select, { target: { value: "/procurement/vendors" } });
      expect(select).toHaveValue("/procurement/vendors");
      expect(screen.queryByRole("navigation", { name: "Page sections" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("PercentInput", () => {
  it("parses whole, decimal and suffixed text to basis points and rejects the rest", () => {
    expect(parseBp("15")).toBe(1500);
    expect(parseBp("15.5")).toBe(1550);
    expect(parseBp("15 %")).toBe(1500);
    expect(parseBp("8.255")).toBe(826);
    expect(parseBp("-5")).toBeNull();
    expect(parseBp("abc")).toBeNull();
    expect(parseBp("")).toBeNull();
  });

  it("reports basis points, flags bad text and renders read-only as text", () => {
    const onChange = vi.fn();
    const { rerender } = render(<PercentInput label="Markup" value={1500} onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Markup" });
    expect(input).toHaveValue("15");
    fireEvent.change(input, { target: { value: "15.5" } });
    expect(onChange).toHaveBeenLastCalledWith(1550);
    onChange.mockClear();
    fireEvent.change(input, { target: { value: "-1" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveAttribute("aria-invalid", "true");
    rerender(<PercentInput label="Markup" value={1500} onChange={onChange} readOnly />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("15 %")).toBeInTheDocument();
  });
});

describe("SettingsList", () => {
  type Item = { id: number; name: string; archived?: boolean };
  const setup = (items: Item[] = [{ id: 1, name: "Support" }, { id: 2, name: "Sales", archived: true }]) => {
    const fns = { onRename: vi.fn(), onArchive: vi.fn(), onRestore: vi.fn(), onAdd: vi.fn() };
    render(
      <ToastProvider>
        <SettingsList items={items} getName={(i) => i.name} getKey={(i) => i.id} isArchived={(i) => !!i.archived} addLabel="Add queue" {...fns} />
      </ToastProvider>,
    );
    return fns;
  };
  const open = (name: string, item: string) => {
    fireEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
    fireEvent.click(screen.getByRole("menuitem", { name: item }));
  };

  it("renames inline with Save, and Cancel leaves the name alone", () => {
    const f = setup();
    open("Support", "Rename");
    fireEvent.change(screen.getByLabelText("Name of Support"), { target: { value: "Helpdesk" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(f.onRename).toHaveBeenCalledWith({ id: 1, name: "Support" }, "Helpdesk");
    open("Support", "Rename");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Name of Support")).toBeNull();
    expect(f.onRename).toHaveBeenCalledTimes(1);
  });

  it("opens the menu with a button, closes it on Escape", () => {
    setup();
    const btn = screen.getByRole("button", { name: "Actions for Support" });
    expect(btn).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(btn);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Rename" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("archives with an Undo toast that restores", () => {
    const f = setup();
    open("Support", "Archive");
    expect(f.onArchive).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Archived Support");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(f.onRestore).toHaveBeenCalledWith({ id: 1, name: "Support" });
  });

  it("hides archived rows until Show archived, then offers Restore", () => {
    const f = setup();
    expect(screen.queryByText("Sales")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show archived (1)" }));
    open("Sales", "Restore");
    expect(f.onRestore).toHaveBeenCalledWith({ id: 2, name: "Sales", archived: true });
  });

  it("adds from the inline row", () => {
    const f = setup();
    fireEvent.click(screen.getByRole("button", { name: "+ Add queue" }));
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Add queue"), { target: { value: " Billing " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(f.onAdd).toHaveBeenCalledWith("Billing");
  });
});
