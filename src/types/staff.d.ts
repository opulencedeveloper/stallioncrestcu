// Staff console types (Phase 6A).

export interface StaffLoadErrorProps {
  message: string;
  // The answer's HTTP status; null when no answer came.
  status: number | null;
  onRetry: () => void;
}
