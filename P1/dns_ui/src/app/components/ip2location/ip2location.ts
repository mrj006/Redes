import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { ModalService } from '../../services/modal.service';
import { type IP2City } from '../../models/ip2location.model';

@Component({
  selector: 'app-ip2location',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <div>
      <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <h2 class="text-2xl font-bold text-gray-900">IP2Location</h2>
        <button (click)="onAdd()"
                class="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2">
          Add Entry
        </button>
      </div>

      @if (showForm()) {
        <div class="bg-white p-6 rounded-lg shadow mb-6">
          <h3 class="text-lg font-semibold mb-4 text-gray-900">{{ editingItem() ? 'Edit' : 'Add' }} IP2Location Entry</h3>
          <form [formGroup]="form" (ngSubmit)="onSubmit()">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label for="ip2-ip" class="block text-sm font-medium text-gray-700">IP Address</label>
                <input id="ip2-ip" formControlName="ip" type="text" [readonly]="!!editingItem()"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                       [class.bg-gray-100]="!!editingItem()" [class.cursor-not-allowed]="!!editingItem()">
              </div>
              <div>
                <label for="ip2-country" class="block text-sm font-medium text-gray-700">Country</label>
                <input id="ip2-country" formControlName="country" type="text"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
              <div>
                <label for="ip2-code" class="block text-sm font-medium text-gray-700">Code</label>
                <input id="ip2-code" formControlName="code" type="text"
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
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Country</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Code</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-200">
              @for (item of items(); track item.ip) {
                <tr class="hover:bg-gray-50">
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{{ item.ip }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.country }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.code }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm">
                    <button (click)="onEdit(item)" class="text-blue-600 hover:text-blue-900 mr-3 focus:outline-none focus:underline">Edit</button>
                    <button (click)="onDelete(item)" class="text-red-600 hover:text-red-900 focus:outline-none focus:underline">Delete</button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="4" class="px-6 py-4 text-center text-sm text-gray-500">No entries found.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class Ip2locationComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly modal = inject(ModalService);
  private readonly fb = inject(FormBuilder);

  protected readonly items = signal<IP2City[]>([]);
  protected readonly loading = signal(false);
  protected readonly showForm = signal(false);
  protected readonly editingItem = signal<IP2City | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    ip: ['', Validators.required],
    country: ['', Validators.required],
    code: ['', Validators.required],
  });

  ngOnInit(): void {
    this.loadItems();
  }

  private loadItems(): void {
    this.loading.set(true);
    this.api.getIP2Locations().subscribe({
      next: (data) => {
        this.items.set(Array.isArray(data) ? data : []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.modal.show({ title: 'Error Loading IP2Location', body: err.error, isError: true });
      },
    });
  }

  protected onAdd(): void {
    this.editingItem.set(null);
    this.form.reset({ ip: '', country: '', code: '' });
    this.showForm.set(true);
  }

  protected onEdit(item: IP2City): void {
    this.editingItem.set(item);
    this.form.setValue({
      ip: item.ip,
      country: item.country,
      code: item.code,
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
    const obs = this.editingItem() ? this.api.updateIP2Location(body) : this.api.addIP2Location(body);
    obs.subscribe({
      next: (res) => {
        this.modal.show({ title: 'Success', body: res, isError: false });
        this.showForm.set(false);
        this.editingItem.set(null);
        this.loadItems();
      },
      error: (err) => {
        this.modal.show({ title: 'Error', body: err.error, isError: true });
      },
    });
  }

  protected onDelete(item: IP2City): void {
    if (!confirm(`Delete IP2Location entry "${item.ip}"?`)) return;
    this.api.deleteIP2Location(item.ip).subscribe({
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
