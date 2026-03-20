{{/* Generate service ports from range */}}
{{- define "router.portRange" -}}
{{- if $.Values.service.dynamicPortRange.enabled -}}
{{- range $port := untilStep ($.Values.service.dynamicPortRange.start | int) ($.Values.service.dynamicPortRange.end | int) 1 -}}
{{- range $protocol := $.Values.service.dynamicPortRange.protocols }}
- name: ranged-port-{{ $port }}-{{ $protocol | lower }}
  port: {{ $port }}
  targetPort: {{ $port }}
  protocol: {{ $protocol }}
  nodePort: {{ $port }}
{{- end }}
{{- end -}}
{{- end -}}
{{- end -}}

{{/* Generate ip tables from range */}}
{{- define "router.iptablesRange" -}}
{{- if $.Values.service.dynamicPortRange.enabled -}}
{{- range $port := untilStep ($.Values.service.dynamicPortRange.start | int) ($.Values.service.dynamicPortRange.end | int) 1 -}}
{{- range $protocol := $.Values.service.dynamicPortRange.protocols }}
iptables -t nat -A PREROUTING -p {{ $protocol | lower }} --dport {{ $port }} -j DNAT --to-destination $ASTERISK_IP:{{ $port }};
iptables -A FORWARD -p {{ $protocol | lower }} -d $ASTERISK_IP --dport {{ $port }} -j ACCEPT;
{{- end }}
{{- end -}}
{{- end -}}
{{- end -}}
