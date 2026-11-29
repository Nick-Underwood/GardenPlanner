export interface UiStateContract {
  loading: boolean;
  error: string;
  empty: boolean;
}

export function toUiState(loading: boolean, error: string, itemCount: number): UiStateContract {
  return {
    loading,
    error,
    empty: !loading && !error && itemCount === 0,
  };
}
