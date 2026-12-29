
export interface MainSession extends AbstractSession, LocalRequest {

}

export interface RestSession extends AbstractSession, RestRequest {
  name: string;
  userAgent: string;
  cacheControl: string;
}

export interface RestRequest extends AbstractRequest {
  method: string;
  protocol: string;
  host: string;
  port: number;
  path: string;
  query: string;
  contentType: string;
  authScheme: string;
  inDataSize: number;
  outDataSize: number;
  inContentEncoding: string;
  outContentEncoding: string;
  bodyContent: string;
  linked: boolean;
}

export interface DatabaseRequest extends AbstractRequest {
  scheme: string;
  host: string;
  port: number;
  name: string;
  schema: string;
  driverVersion: string;
  productName: string;
  productVersion: string;
  command: string;
}

export interface FtpRequest extends AbstractRequest {
  protocol: string;
  host: string;
  port: number;
  serverVersion: string;
  clientVersion: string;
}

export interface MailRequest extends AbstractRequest {
  protocol: string;
  host: string;
  port: number;
  mails: Array<Mail>;
}

export interface DirectoryRequest extends AbstractRequest {
  protocol: string;
  host: string;
  port: number;
}

export interface LocalRequest extends AbstractRequest {
  name: string;
  type: string;
  location: string;
}

export interface DatabaseRequestStage extends AbstractStage {
  payload?: StagePayload;
}

export interface DirectoryRequestStage extends AbstractStage {
  payload?: StagePayload;
}

export interface FtpRequestStage extends AbstractStage {
  payload?: StagePayload;
}

export interface HttpRequestStage extends AbstractStage {

}

export interface HttpSessionStage extends AbstractStage {

}

export interface MailRequestStage extends AbstractStage {

}

export interface Mail {
  subject: string;
  contentType: string;
  from: Array<string>;
  recipients: Array<string>;
  replyTo: Array<string>;
  size: number;
}

export interface UserAction {
  name: string;
  nodeName: string;
  type: string;
  scope?: string;
  start: Date;
}

export interface SessionEvent {
  '@type': string;
  instant: number;
  type: string;
  sessionId: string;
  value?: string;
  scope?: string;
  location?: string;
}

export interface AbstractSession {
  requestsMask: number;
  instanceId: string;
  asyncDuration?: number;
}

export interface AbstractRequest {
  user: string;
  start: number;
  end: number;
  threadName: string;
  command: string;
  sessionId: string;
  instanceId: string;
  id: string;
  status: number;
}

export interface AbstractStage {
  name: string;
  start: number;
  end: number;
  exception: ExceptionInfo;
  command: string;
  arg: string;
  order: number;
  requestId: string;
  instanceId: string;
}

export interface ExceptionInfo {
  type: string;
  message: string;
  offset?: number;
  stackTraceRows?: StackTraceRow[];
  cause?: ExceptionInfo;
  hasStack?: boolean;
  traceId?: string;
  traceType?: number;
}

export interface StackTraceRow {
  className: string;
  methodName?: string | null;
  lineNumber: number;
  fileName?: string | null;
}

export interface InstanceEnvironment {
  id: string;
  name: string;
  version: string;
  address: string;
  env: string;
  namespace: string;
  os: string;
  re: string;
  user: string;
  type: string;
  instant: number;
  end: number;
  branch: string;
  hash: string;
  collector: string;
  resource: MachineResource;
  configuration: InspectCollectorConfiguration;
  properties:any;
  additionalProperties?: Record<string, unknown> | null;
}

export interface InspectCollectorConfiguration {
  scheduling: SchedulingProperties;
  tracing: TracingProperties;
}

export interface MachineResource {
  minHeap: number;
  maxHeap: number;
  minMeta: number;
  maxMeta: number;
  diskTotalSpace: number;
  availableProcessors?: number;
}

export interface SchedulingProperties {
  interval: number;
}

export interface TracingProperties {
  queueCapacity: number;
}

export interface LogEntry {
  instant: number;
  appName: string;
  level: string;
  message: string;
  thread: string;
  action: string;
  instanceEnv: string;
  startMs: number;
  hasStack: boolean;
  errType?: string;
  version?: string;
  branch?: string;
}

export interface StagePayload {
  args: string[];
  count: number[];
}

export interface BrowserConfigDto {
  deviceDisplayResolution: string;
  deviceOrientation: string;
  deviceConnectivity: string;
  saveData: boolean;
  windowViewportBounds: string;
  windowZoomLevel: string;
  userLanguage: string;
  userTheme: string;
  instanceId: string;
}

export interface TimelineItem {
  kind: 'event' | 'exception';
  event?: SessionEvent;
  exception?: ExceptionInfo;
}