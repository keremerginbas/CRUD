/* 3B sahne açılamazsa (WebGL kapalı, eski cihaz) sayfanın geri kalanı çalışmaya devam etsin. */
import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

export default class SceneBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[Designer] 3B ön izleme başlatılamadı", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-full items-center justify-center p-6 text-center text-sm text-white/80">
        <p className="max-w-xs">
          3B ön izleme bu cihazda açılamadı. Ayarları yapıp sipariş vermeye devam edebilirsiniz; üretim provası siparişinize yine eklenir.
        </p>
      </div>
    );
  }
}
