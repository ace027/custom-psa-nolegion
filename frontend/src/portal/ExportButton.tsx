import DownloadButton from "./DownloadButton";

export { DownloadStatus, useDownload } from "./DownloadButton";

export default function ExportButton({ kind, label }: { kind: "tickets" | "invoices" | "devices"; label: string }) {
  return <DownloadButton url={`/api/v1/portal/export/${kind}.csv`} filename={`${kind}.csv`} label={label} variant="button" />;
}
