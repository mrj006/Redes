import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CookieService } from 'ngx-cookie-service';
import { environment } from '../../environments/environment';
import { IP2City } from '../models/ip2location.model';
import { DnsRecord } from '../models/record.model';
import { HTTPHealthCheck, TCPHealthCheck } from '../models/health-check.model';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly cookieService = inject(CookieService);

  private url(key: keyof typeof environment): string {
    return `${environment.DNS_API_HOST}${environment[key]}`;
  }

  private queryParams(params: Record<string, string>): string {
    let paramsString = Object.entries(params)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&');

    let username = this.cookieService.get('username');
    
    if (username) {
      paramsString += `&user=${encodeURIComponent(username)}`;
    }
    
    let token = this.cookieService.get('auth_token');
    
    if (token) {
      paramsString += `&token=${encodeURIComponent(token)}`;
    }

    return paramsString;
  }

  // Records
  getRecords(): Observable<DnsRecord[]> {
    return this.http.get<DnsRecord[]>(this.url('DNS_API_RECORD_GET'));
  }
  addRecord(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.post(`${this.url('DNS_API_RECORD_ADD')}?${params}`, body, {responseType: 'text'});
  }
  deleteRecord(name: string): Observable<string> {
    let params = this.queryParams({"name": name});
    return this.http.delete(`${this.url('DNS_API_RECORD_DEL')}?${params}`, {responseType: 'text'});
  }
  updateRecord(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.put(`${this.url('DNS_API_RECORD_UPD')}?${params}`, body, {responseType: 'text'});
  }

  // IP2Location
  getIP2Locations(): Observable<IP2City[]> {
    return this.http.get<IP2City[]>(this.url('DNS_API_IP2LOCATION_GET'));
  }
  addIP2Location(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.post(`${this.url('DNS_API_IP2LOCATION_ADD')}?${params}`, body, {responseType: 'text'});
  }
  deleteIP2Location(ip: string): Observable<string> {
    let params = this.queryParams({"ip": ip});
    return this.http.delete(`${this.url('DNS_API_IP2LOCATION_DEL')}?${params}`, {responseType: 'text'});
  }
  updateIP2Location(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.put(`${this.url('DNS_API_IP2LOCATION_UPD')}?${params}`, body, {responseType: 'text'});
  }

  // HTTP Checks
  getHTTPChecks(): Observable<HTTPHealthCheck[]> {
    return this.http.get<HTTPHealthCheck[]>(this.url('DNS_API_HTTP_CHECK_GET'));
  }
  addHTTPCheck(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.post(`${this.url('DNS_API_HTTP_CHECK_ADD')}?${params}`, body, {responseType: 'text'});
  }
  deleteHTTPCheck(name: string): Observable<string> {
    let params = this.queryParams({"name": name});
    return this.http.delete(`${this.url('DNS_API_HTTP_CHECK_DEL')}?${params}`, {responseType: 'text'});
  }
  updateHTTPCheck(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.put(`${this.url('DNS_API_HTTP_CHECK_UPD')}?${params}`, body, {responseType: 'text'});
  }

  // TCP Checks
  getTCPChecks(): Observable<TCPHealthCheck[]> {
    return this.http.get<TCPHealthCheck[]>(this.url('DNS_API_TCP_CHECK_GET'));
  }
  addTCPCheck(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.post(`${this.url('DNS_API_TCP_CHECK_ADD')}?${params}`, body, {responseType: 'text'});
  }
  deleteTCPCheck(name: string): Observable<string> {
    let params = this.queryParams({"name": name});
    return this.http.delete(`${this.url('DNS_API_TCP_CHECK_DEL')}?${params}`, {responseType: 'text'});
  }
  updateTCPCheck(body: unknown): Observable<string> {
    let params = this.queryParams({});
    return this.http.put(`${this.url('DNS_API_TCP_CHECK_UPD')}?${params}`, body, {responseType: 'text'});
  }
}
