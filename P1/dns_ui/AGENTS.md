# Angular Best Practices and Guidelines

You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

### Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `computed()` for derived state
- Set `changeDetection: ChangeDetectionStrategy.OnPush` in `@Component` decorator
- Prefer inline templates for small components
- Prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Use the `inject()` function instead of constructor injection

# DNS UI - Agent Instructions

This is a simply UI component with the following features or requirements:

- To be shipped as a Docker container
- Will have a simply login screen asking for basic authentication. The credentials will be sent to a validation endpoint
- Will provide a view/window for CRUD operations for multiple models
- will connect to a backend using the provided env vars for each available endpoint
- Will show the backend api call responses as a custom modal
- Will be a responsive webpage, using Tailwind CSS

## Env Vars

At a minimum, the following are the required variables:

- DNS_API_HOST
- DNS_API_AUTH_CHECK
- DNS_API_RECORD_GET
- DNS_API_RECORD_ADD
- DNS_API_RECORD_DEL
- DNS_API_RECORD_UPD
- DNS_API_IP2LOCATION_GET
- DNS_API_IP2LOCATION_ADD
- DNS_API_IP2LOCATION_DEL
- DNS_API_IP2LOCATION_UPD
- DNS_API_HTTP_CHECK_GET
- DNS_API_HTTP_CHECK_ADD
- DNS_API_HTTP_CHECK_DEL
- DNS_API_HTTP_CHECK_UPD
- DNS_API_TCP_CHECK_GET
- DNS_API_TCP_CHECK_ADD
- DNS_API_TCP_CHECK_DEL
- DNS_API_TCP_CHECK_UPD

## CRUD

The UI will have a view/window to manage the Create, Read, Update, Delete (CRUD) operations for the models below. Each operation may have its route

- Record
- IP2Location
- HTTP Check
- TCP Check

## Model

Each model can be define with its schema

### Record

```typescript
export enum StandardRecordType {
  A = 'A',
  AAAA = 'AAAA',
}

export enum CustomType {
  Regular = 'Regular',
  RoundTrip = 'RoundTrip',
  Weight = 'Weight',
  Geo = 'Geo',
}

export interface RoundTripData {
  country: string;
  latency: number;
}

export interface CustomDataValue {
  regular: number;
  round_trip: RoundTripData[];
  weight: number;
  geo: string;
}

export interface CustomData {
  data: string;
  values: CustomDataValue;
  healthy: boolean;
}

export interface Record {
  name: string;
  ttl: number;
  class: number;
  rtype: StandardRecordType;
  data: CustomData[];
  ctype: CustomType;
}
```

### IP2Location

```typescript
export interface City {
  names: { [key: string]: string };
}

export interface Continent {
  code: string;
  geoname_id: number;
  names: { [key: string]: string };
}

export interface Country {
  geoname_id: number;
  is_in_european_union: boolean;
  iso_code: string;
  names: { [key: string]: string };
}

export interface Location {
  longitude: number;
  latitude: number;
}

export interface Subdivision {
  names: { [key: string]: string };
}

export interface MMDBCity {
  city: City;
  continent: Continent;
  country: Country;
  location: Location;
  subdivisions: Subdivision[];
}

export interface IP2City {
  ip: string;
  data: MMDBCity;
}
```

### HTTP and TCP Check

The HTTP Check model uses the TCP Check model as base

```typescript
export interface TCPHealthCheck {
  name: string;
  ip: string;
  timeout: number;
  retries: number;
  interval: number;
  port: number;
}

export interface HTTPHealthCheck extends TCPHealthCheck {
  url: string;
  status: number;
  auth: boolean;
  user: string;
  pass: string;
}

export interface HealthCheckResult {
  country: string;
  up: boolean;
  rtt_ms: number;
}

export interface HealthCheckResponse {
  name: string;
  ip: string;
  up: boolean;
  results: HealthCheckResult[];
}
```
