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

export interface DnsRecord {
  name: string;
  ttl: number;
  class: number;
  rtype: StandardRecordType;
  data: CustomData[];
  ctype: CustomType;
}
