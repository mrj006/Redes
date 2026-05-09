import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { ModalService } from '../../services/modal.service';
import { type TCPHealthCheck } from '../../models/health-check.model';

@Component({
  selector: 'app-tcp-checks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <div>
      <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <h2 class="text-2xl font-bold text-gray-900">TCP Health Checks</h2>
        <button (click)="onAdd()"
                class="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2">
          Add Check
        </button>
      </div>

      @if (showForm()) {
        <div class="bg-white p-6 rounded-lg shadow mb-6">
          <h3 class="text-lg font-semibold mb-4 text-gray-900">{{ editingItem() ? 'Edit' : 'Add' }} TCP Check</h3>
          <form [formGroup]="form" (ngSubmit)="onSubmit()">
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label for="tcp-ip" class="block text-sm font-medium text-gray-700">IP Address</label>
                <input id="tcp-ip" formControlName="ip" type="text" [readonly]="!!editingItem()"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                       [class.bg-gray-100]="!!editingItem()" [class.cursor-not-allowed]="!!editingItem()">
              </div>
              <div>
                <label for="tcp-name" class="block text-sm font-medium text-gray-700">Name</label>
                <input id="tcp-name" formControlName="name" type="text"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
              <div>
                <label for="tcp-port" class="block text-sm font-medium text-gray-700">Port</label>
                <input id="tcp-port" formControlName="port" type="number"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
              <div>
                <label for="tcp-timeout" class="block text-sm font-medium text-gray-700">Timeout (ms)</label>
                <input id="tcp-timeout" formControlName="timeout" type="number"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
              <div>
                <label for="tcp-retries" class="block text-sm font-medium text-gray-700">Retries</label>
                <input id="tcp-retries" formControlName="retries" type="number"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
              <div>
                <label for="tcp-interval" class="block text-sm font-medium text-gray-700">Interval (ms)</label>
                <input id="tcp-interval" formControlName="interval" type="number"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
            </div>
            <div class="mt-4 flex space-x-2">
              <button type="submit"
                      class="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2">
                Save
              </button>
              <button type="button" (click)="onCancel()"
                      class="bg-gray-300 text-gray-700 px-4 py-2 rounded-md hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2">
                Cancel
              </button>
            </div>
          </form>
        </div>
      }

      @if (loading()) {
        <p class="text-gray-500" aria-live="polite">Loading...</p>
      } @else {
        <div class="overflow-x-auto">
          <table class="min-w-full bg-white rounded-lg shadow">
            <thead class="bg-gray-50">
              <tr>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">IP</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Port</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Timeout</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Retries</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Interval</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-200">
              @for (item of items(); track item.ip) {
                <tr class="hover:bg-gray-50">
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.ip }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{{ item.name }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.port }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.timeout }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.retries }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.interval }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm">
                    <button (click)="onEdit(item)" class="text-blue-600 hover:text-blue-900 mr-3 focus:outline-none focus:underline">Edit</button>
                    <button (click)="onDelete(item)" class="text-red-600 hover:text-red-900 focus:outline-none focus:underline">Delete</button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="7" class="px-6 py-4 text-center text-sm text-gray-500">No TCP checks found.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class TcpChecksComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly modal = inject(ModalService);
  private readonly fb = inject(FormBuilder);

  protected readonly items = signal<TCPHealthCheck[]>([]);
  protected readonly loading = signal(false);
  protected readonly showForm = signal(false);
  protected readonly editingItem = signal<TCPHealthCheck | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    ip: ['', Validators.required],
    name: ['', Validators.required],
    port: [80, Validators.required],
    timeout: [5000, Validators.required],
    retries: [3, Validators.required],
    interval: [30000, Validators.required],
  });

  ngOnInit(): void {
    this.loadItems();
  }

  private loadItems(): void {
    this.loading.set(true);
    this.api.getTCPChecks().subscribe({
      next: (data) => {
        this.items.set(Array.isArray(data) ? data : []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.modal.show({ title: 'Error Loading TCP Checks', body: err.error, isError: true });
      },
    });
  }

  protected onAdd(): void {
    this.editingItem.set(null);
    this.form.reset({ ip: '', name: '', port: 80, timeout: 5000, retries: 3, interval: 30000 });
    this.showForm.set(true);
  }

  protected onEdit(item: TCPHealthCheck): void {
    this.editingItem.set(item);
    this.form.setValue({
      ip: item.ip,
      name: item.name,
      port: item.port,
      timeout: item.timeout,
      retries: item.retries,
      interval: item.interval,
    });
    this.showForm.set(true);
  }

  protected onCancel(): void {
    this.showForm.set(false);
    this.editingItem.set(null);
  }

  protected onSubmit(): void {
    if (this.form.invalid) return;
    const body = this.form.getRawValue();
    const obs = this.editingItem() ? this.api.updateTCPCheck(body) : this.api.addTCPCheck(body);
    obs.subscribe({
      next: (res) => {
        this.modal.show({ title: 'Success', body: res, isError: false });
        this.showForm.set(false);
        this.editingItem.set(null);
        this.loadItems();
      },
      error: (err) => {
        console.error(err);
        this.modal.show({ title: 'Error', body: err.error, isError: true });
      },
    });
  }

  protected onDelete(item: TCPHealthCheck): void {
    if (!confirm(`Delete TCP check "${item.name}"?`)) return;
    this.api.deleteTCPCheck(item.name).subscribe({
      next: (res) => {
        this.modal.show({ title: 'Deleted', body: res, isError: false });
        this.loadItems();
      },
      error: (err) => {
        this.modal.show({ title: 'Error', body: err.error, isError: true });
      },
    });
  }
}
