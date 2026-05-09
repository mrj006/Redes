import { Component, ChangeDetectionStrategy, inject, computed } from '@angular/core';
import { ModalService } from '../../services/modal.service';

@Component({
  selector: 'app-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (modal.visible()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
           (click)="modal.close()" (keydown.escape)="modal.close()"
           role="dialog" aria-modal="true" [attr.aria-label]="modal.data()?.title">
        <div class="bg-white rounded-lg shadow-xl max-w-lg w-full mx-4 max-h-[80vh] flex flex-col"
             (click)="$event.stopPropagation()">
          <div class="flex items-center justify-between px-6 py-4 border-b"
               [class]="headerClass()">
            <h2 class="text-lg font-semibold">{{ modal.data()?.title }}</h2>
            <button (click)="modal.close()"
                    class="text-2xl leading-none hover:opacity-70 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500"
                    aria-label="Close dialog">&times;</button>
          </div>
          <div class="px-6 py-4 overflow-auto">
            <pre class="whitespace-pre-wrap text-sm text-gray-800 break-words">{{ modal.data()?.body }}</pre>
          </div>
          <div class="px-6 py-4 border-t flex justify-end">
            <button (click)="modal.close()"
                    class="bg-gray-600 text-white px-4 py-2 rounded-md hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2">
              Close
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ModalComponent {
  protected readonly modal = inject(ModalService);

  protected readonly headerClass = computed(() =>
    this.modal.data()?.isError ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800'
  );
}
