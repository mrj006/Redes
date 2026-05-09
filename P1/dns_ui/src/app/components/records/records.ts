import { Component, ChangeDetectionStrategy, inject, signal, OnInit, computed } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, FormArray, FormGroup, Validators } from '@angular/forms';
import { ApiService } from '../../services/api.service';
import { ModalService } from '../../services/modal.service';
import { type DnsRecord, type CustomData, type RoundTripData, StandardRecordType, CustomType } from '../../models/record.model';

@Component({
  selector: 'app-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  template: `
    <div>
      <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <h2 class="text-2xl font-bold text-gray-900">DNS Records</h2>
        <button (click)="onAdd()"
                class="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2">
          Add Record
        </button>
      </div>

      @if (showForm()) {
        <div class="bg-white p-6 rounded-lg shadow mb-6">
          <h3 class="text-lg font-semibold mb-4 text-gray-900">{{ editingItem() ? 'Edit' : 'Add' }} Record</h3>
          <form [formGroup]="form" (ngSubmit)="onSubmit()">
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label for="rec-name" class="block text-sm font-medium text-gray-700">Name</label>
                <input id="rec-name" formControlName="name" type="text" [readonly]="!!editingItem()"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                       [class.bg-gray-100]="!!editingItem()" [class.cursor-not-allowed]="!!editingItem()">
              </div>
              <div>
                <label for="rec-ttl" class="block text-sm font-medium text-gray-700">TTL</label>
                <input id="rec-ttl" formControlName="ttl" type="number"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
              </div>
              <div>
                <label for="rec-class" class="block text-sm font-medium text-gray-700">Class</label>
                <input id="rec-class" formControlName="class" type="number" [readonly]="!!editingItem()"
                       class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                       [class.bg-gray-100]="!!editingItem()" [class.cursor-not-allowed]="!!editingItem()">
              </div>
              <div>
                <label for="rec-rtype" class="block text-sm font-medium text-gray-700">Record Type</label>
                <select id="rec-rtype" formControlName="rtype"
                        class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
                  @for (t of recordTypes; track t) {
                    <option [value]="t">{{ t }}</option>
                  }
                </select>
              </div>
              <div>
                <label for="rec-ctype" class="block text-sm font-medium text-gray-700">Custom Type</label>
                <select id="rec-ctype" formControlName="ctype" (change)="onCtypeChange()"
                        class="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500">
                  @for (t of customTypes; track t) {
                    <option [value]="t">{{ t }}</option>
                  }
                </select>
              </div>
            </div>

            <!-- CustomData array -->
            <div class="mt-6" formArrayName="data">
              <div class="flex items-center justify-between mb-2">
                <span class="text-sm font-medium text-gray-700">Data Entries</span>
                <button type="button" (click)="addDataEntry()"
                        class="text-sm bg-green-600 text-white px-3 py-1 rounded-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2">
                  + Add Entry
                </button>
              </div>
              @for (dataCtrl of dataArray.controls; track $index; let i = $index) {
                <div class="border border-gray-200 rounded-md p-4 mb-3 bg-gray-50" [formGroupName]="i">
                  <div class="flex items-center justify-between mb-3">
                    <span class="text-sm font-semibold text-gray-700">Entry {{ i + 1 }}</span>
                    <button type="button" (click)="removeDataEntry(i)"
                            class="text-sm text-red-600 hover:text-red-800 focus:outline-none focus:underline">
                      Remove
                    </button>
                  </div>
                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label class="block text-xs font-medium text-gray-600">Data (IP/value)</label>
                      <input formControlName="data" type="text"
                             class="mt-1 w-full px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div>
                      <label class="block text-xs font-medium text-gray-600">Healthy</label>
                      <select formControlName="healthy"
                              class="mt-1 w-full px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <option [ngValue]="true">Yes</option>
                        <option [ngValue]="false">No</option>
                      </select>
                    </div>
                  </div>

                  <!-- Values section based on ctype -->
                  <div class="mt-3" formGroupName="values">
                    @switch (selectedCtype()) {
                      @case ('Weight') {
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label class="block text-xs font-medium text-gray-600">Weight</label>
                            <input formControlName="weight" type="number"
                                   class="mt-1 w-full px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                          </div>
                        </div>
                      }
                      @case ('Geo') {
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label class="block text-xs font-medium text-gray-600">Geo (country code)</label>
                            <input formControlName="geo" type="text"
                                   class="mt-1 w-full px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                          </div>
                        </div>
                      }
                      @case ('RoundTrip') {
                        <div formArrayName="round_trip">
                          <div class="flex items-center justify-between mb-2">
                            <span class="text-xs font-medium text-gray-600">Round Trip Entries</span>
                            <button type="button" (click)="addRoundTripEntry(i)"
                                    class="text-xs bg-indigo-600 text-white px-2 py-1 rounded-md hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1">
                              + Add RT
                            </button>
                          </div>
                          @for (rtCtrl of getRoundTripArray(i).controls; track $index; let j = $index) {
                            <div class="flex items-center gap-2 mb-2" [formGroupName]="j">
                              <div class="flex-1">
                                <input formControlName="country" type="text" placeholder="Country code"
                                       class="w-full px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                              </div>
                              <div class="flex-1">
                                <input formControlName="latency" type="number" placeholder="Latency (ms)"
                                       class="w-full px-2 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                              </div>
                              <button type="button" (click)="removeRoundTripEntry(i, j)"
                                      class="text-red-600 hover:text-red-800 text-sm focus:outline-none focus:underline">
                                &times;
                              </button>
                            </div>
                          }
                        </div>
                      }
                    }
                  </div>
                </div>
              }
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
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">TTL</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Class</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Type</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Custom Type</th>
                <th scope="col" class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-200">
              @for (item of items(); track item.name) {
                <tr class="hover:bg-gray-50">
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{{ item.name }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.ttl }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.class }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.rtype }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{{ item.ctype }}</td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm">
                    <button (click)="onEdit(item)" class="text-blue-600 hover:text-blue-900 mr-3 focus:outline-none focus:underline">Edit</button>
                    <button (click)="onDelete(item)" class="text-red-600 hover:text-red-900 focus:outline-none focus:underline">Delete</button>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="px-6 py-4 text-center text-sm text-gray-500">No records found.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class RecordsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly modal = inject(ModalService);
  private readonly fb = inject(FormBuilder);

  protected readonly items = signal<DnsRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly showForm = signal(false);
  protected readonly editingItem = signal<DnsRecord | null>(null);
  protected readonly selectedCtype = signal<string>(CustomType.Regular);

  protected readonly recordTypes = Object.values(StandardRecordType);
  protected readonly customTypes = Object.values(CustomType);

  protected readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    ttl: [0, Validators.required],
    class: [1, Validators.required],
    rtype: [StandardRecordType.A, Validators.required],
    ctype: [CustomType.Regular as string, Validators.required],
    data: this.fb.array<FormGroup>([]),
  });

  get dataArray(): FormArray<FormGroup> {
    return this.form.controls.data;
  }

  getRoundTripArray(dataIndex: number): FormArray<FormGroup> {
    const dataGroup = this.dataArray.at(dataIndex);
    const valuesGroup = dataGroup.get('values') as FormGroup;
    return valuesGroup.get('round_trip') as FormArray<FormGroup>;
  }

  protected onCtypeChange(): void {
    this.selectedCtype.set(this.form.controls.ctype.value);
  }

  protected addDataEntry(): void {
    this.dataArray.push(this.createDataGroup());
  }

  protected removeDataEntry(index: number): void {
    this.dataArray.removeAt(index);
  }

  protected addRoundTripEntry(dataIndex: number): void {
    this.getRoundTripArray(dataIndex).push(this.createRoundTripGroup());
  }

  protected removeRoundTripEntry(dataIndex: number, rtIndex: number): void {
    this.getRoundTripArray(dataIndex).removeAt(rtIndex);
  }

  private createDataGroup(entry?: CustomData): FormGroup {
    return this.fb.group({
      data: [entry?.data ?? '', Validators.required],
      healthy: [entry?.healthy ?? true],
      values: this.fb.group({
        regular: [entry?.values?.regular ?? 0],
        weight: [entry?.values?.weight ?? 0],
        geo: [entry?.values?.geo ?? ''],
        round_trip: this.fb.array(
          (entry?.values?.round_trip ?? []).map(rt => this.createRoundTripGroup(rt))
        ),
      }),
    });
  }

  private createRoundTripGroup(rt?: RoundTripData): FormGroup {
    return this.fb.group({
      country: [rt?.country ?? '', Validators.required],
      latency: [rt?.latency ?? 0, Validators.required],
    });
  }

  ngOnInit(): void {
    this.loadItems();
  }

  private loadItems(): void {
    this.loading.set(true);
    this.api.getRecords().subscribe({
      next: (data) => {
        this.items.set(Array.isArray(data) ? data : []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.modal.show({ title: 'Error Loading Records', body: err.error, isError: true });
      },
    });
  }

  protected onAdd(): void {
    this.editingItem.set(null);
    this.form.reset({ name: '', ttl: 0, class: 1, rtype: StandardRecordType.A, ctype: CustomType.Regular });
    this.dataArray.clear();
    this.selectedCtype.set(CustomType.Regular);
    this.showForm.set(true);
  }

  protected onEdit(item: DnsRecord): void {
    this.editingItem.set(item);
    this.form.patchValue({
      name: item.name,
      ttl: item.ttl,
      class: item.class,
      rtype: item.rtype,
      ctype: item.ctype,
    });
    this.dataArray.clear();
    for (const entry of item.data) {
      this.dataArray.push(this.createDataGroup(entry));
    }
    this.selectedCtype.set(item.ctype);
    this.showForm.set(true);
  }

  protected onCancel(): void {
    this.showForm.set(false);
    this.editingItem.set(null);
  }

  protected onSubmit(): void {
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const body = {
      name: raw.name,
      ttl: raw.ttl,
      class: raw.class,
      rtype: raw.rtype,
      ctype: raw.ctype,
      data: raw.data.map((d: Record<string, unknown>) => {
        const values = d['values'] as Record<string, unknown>;
        return {
          data: d['data'],
          healthy: d['healthy'],
          values: {
            regular: raw.ctype === CustomType.Regular ? values['regular'] : 0,
            weight: raw.ctype === CustomType.Weight ? values['weight'] : 0,
            geo: raw.ctype === CustomType.Geo ? (values['geo'] as string) : '',
            round_trip: raw.ctype === CustomType.RoundTrip ? values['round_trip'] : [],
          },
        };
      }),
    };
    const obs = this.editingItem() ? this.api.updateRecord(body) : this.api.addRecord(body);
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

  protected onDelete(item: DnsRecord): void {
    if (!confirm(`Delete record "${item.name}"?`)) return;
    this.api.deleteRecord(item.name).subscribe({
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
