import { Injectable, signal } from '@angular/core';

export interface ModalData {
  title: string;
  body: string;
  isError: boolean;
}

@Injectable({ providedIn: 'root' })
export class ModalService {
  readonly visible = signal(false);
  readonly data = signal<ModalData | null>(null);

  show(data: ModalData): void {
    this.data.set(data);
    this.visible.set(true);
  }

  close(): void {
    this.visible.set(false);
    this.data.set(null);
  }
}
