import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("[Sayfa hatası]", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-8 text-foreground">
          <div className="flex w-full max-w-md flex-col items-center text-center">
            <AlertTriangle size={48} className="mb-6 text-destructive" aria-hidden="true" />
            <h1 className="display-font mb-3 text-2xl font-bold">Beklenmeyen bir hata oluştu</h1>
            <p className="mb-6 text-sm text-muted-foreground">
              Sayfa yüklenirken bir sorun oluştu. Sayfayı yenileyerek tekrar deneyebilirsiniz.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <RotateCcw size={16} aria-hidden="true" />
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
