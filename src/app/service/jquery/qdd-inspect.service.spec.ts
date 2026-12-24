import {HttpClientTestingModule, HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {QddInspectService, QddRequestType} from './qdd-inspect.service';

describe('QddInspectService', () => {
  let service: QddInspectService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [HttpClientTestingModule]});
    service = TestBed.inject(QddInspectService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const cases: {type: QddRequestType; path: string; dataset: string; parentField: string}[] = [
    {type: 'JDBC', path: 'request/database', dataset: 'database_request', parentField: 'parent'},
    {type: 'HTTP', path: 'request/rest', dataset: 'rest_request', parentField: 'parent'},
    {type: 'FTP', path: 'request/ftp', dataset: 'ftp_request', parentField: 'parent'},
    {type: 'LDAP', path: 'request/ldap', dataset: 'ldap_request', parentField: 'parent'},
    {type: 'SMTP', path: 'request/smtp', dataset: 'smtp_request', parentField: 'parent'},
    {type: 'LOCAL', path: 'request/local', dataset: 'local_request', parentField: 'parent'},
    {type: 'EVENT', path: 'session/event', dataset: 'session_event', parentField: 'sessionId'},
    {type: 'HTTP_LINKED', path: 'request/rest', dataset: 'rest_request', parentField: 'parent'}
  ];

  it('regroupe les synthèses et applications des sessions asynchrones principales et REST', () => {
    const start = new Date('2026-12-01T00:00:00.000Z');
    const end = new Date('2026-12-02T00:00:00.000Z');
    let summary: unknown;
    let applications: unknown;
    service.getMissingSessionSummary('ASYNC_PENDING', 'nova-dev', start, end).subscribe(rows => summary = rows);
    service.getMissingSessionApplications('ASYNC_PENDING', 'nova-dev', start, end).subscribe(rows => applications = rows);
    const main = http.match(req => req.url.endsWith('/jquery/session/main'));
    const rest = http.match(req => req.url.endsWith('/jquery/session/rest'));
    expect(main.length).toBe(2);
    expect(rest.length).toBe(2);
    for (const [requests, dataset] of [[main, 'main_session'], [rest, 'rest_session']] as const) {
      for (const {request} of requests) {
        expect(request.params.get(`${dataset}.async_duration.eq`)).toBe('-1');
        expect(request.params.get('instance.namespace')).toBe('nova-dev');
        expect(request.params.get(`${dataset}.start.ge`)).toBe(start.toISOString());
        expect(request.params.get(`${dataset}.start.lt`)).toBe(end.toISOString());
      }
    }
    main[0].flush([{count: 2, firstSeen: 10, lastSeen: 30}]);
    rest[0].flush([{count: 1, firstSeen: 20, lastSeen: 40}]);
    main[1].flush([{appName: 'app', count: 2, firstSeen: 10, lastSeen: 30}]);
    rest[1].flush([{appName: 'app', count: 1, firstSeen: 20, lastSeen: 40}, {appName: null, count: 1, firstSeen: 50, lastSeen: 50}]);
    expect(summary).toEqual([{count: 3, firstSeen: 10, lastSeen: 40}]);
    expect(applications).toEqual([
      {appName: 'app', count: 3, firstSeen: 10, lastSeen: 40},
      {appName: null, count: 1, firstSeen: 50, lastSeen: 50}
    ]);
  });

  it('fusionne et pagine les détails asynchrones des deux types', () => {
    const start = new Date('2026-12-01T00:00:00.000Z');
    const end = new Date('2026-12-02T00:00:00.000Z');
    let rows: unknown;
    service.getMissingSessionRequests('ASYNC_PENDING', 'nova-dev', start, end, 2, 2, null).subscribe(result => rows = result);
    const main = http.expectOne(req => req.url.endsWith('/jquery/session/main'));
    const rest = http.expectOne(req => req.url.endsWith('/jquery/session/rest'));
    for (const {request} of [main, rest]) {
      expect(request.params.get('offset')).toBe('0');
      expect(request.params.get('limit')).toBe('4');
      expect(request.params.has('instance.app_name.isNull')).toBeTrue();
    }
    expect(main.request.params.get('select')).toContain('main_session.type:type');
    expect(rest.request.params.get('select')).toContain('rest_session.path:path');
    main.flush([{id: 'a', start: 5}, {id: 'b', start: 3}, {id: 'c', start: 1}]);
    rest.flush([{id: 'd', start: 4}, {id: 'e', start: 2}]);
    expect(rows).toEqual([{id: 'b', start: 3, sessionKind: 'main'}, {id: 'e', start: 2, sessionKind: 'rest'}]);
  });

  cases.forEach(({type, path, dataset, parentField}) => {
    it(`récupère la synthèse et la répartition ${type} avec les mêmes filtres`, () => {
      const start = new Date('2026-12-01T00:00:00.000Z');
      const end = new Date('2026-12-02T00:00:00.000Z');
      const summary = [{count: 2, firstSeen: 1796083200000, lastSeen: 1796086800000}];
      const applications = [{appName: 'app', ...summary[0]}];
      let actualSummary: unknown;
      let actualApplications: unknown;
      service.getMissingSessionSummary(type, 'nova-dev', start, end).subscribe(rows => actualSummary = rows);
      service.getMissingSessionApplications(type, 'nova-dev', start, end).subscribe(rows => actualApplications = rows);

      const requests = http.match(req => req.url.endsWith(`/jquery/${path}`));
      expect(requests.length).toBe(2);
      for (const request of requests) {
        expect(request.request.params.get('join')).toBe(type === 'HTTP_LINKED'
          ? 'instance,leftJoin(rest_session:linked_session).criteria(rest_request.id.eq(linked_session.id))'
          : `instance,leftJoin(main_session).criteria(${dataset}.${parentField}.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.${parentField}.eq(rest_session.id))`);
        expect(request.request.params.get('instance.namespace')).toBe('nova-dev');
        expect(request.request.params.get(`${dataset}.start.ge`)).toBe(start.toISOString());
        expect(request.request.params.get(`${dataset}.start.lt`)).toBe(end.toISOString());
        if (type === 'HTTP_LINKED') {
          expect(request.request.params.get('rest_request.linked')).toBe('true');
          expect(request.request.params.get('linked_session.id.isNull')).toBe('');
        } else {
          expect(request.request.params.get('main_session.id.isNull')).toBe('');
          expect(request.request.params.get('rest_session.id.isNull')).toBe('');
        }
      }
      expect(requests[0].request.params.get('select')).toBe(`count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`);
      expect(requests[1].request.params.get('select')).toBe(`instance.app_name:appName,count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`);
      expect(requests[1].request.params.get('order')).toBe('count.desc');
      requests[0].flush(summary);
      requests[1].flush(applications);
      expect(actualSummary).toEqual(summary);
      expect(actualApplications).toEqual(applications);
    });

    it(`récupère les éléments ${type} paginés`, () => {
      const start = new Date('2026-12-01T00:00:00.000Z');
      const end = new Date('2026-12-02T00:00:00.000Z');
      let actualRequests: unknown;
      service.getMissingSessionRequests(type, 'nova-dev', start, end, 20, 21, 'app').subscribe(rows => actualRequests = rows);

      const request = http.expectOne(req => req.url.endsWith(`/jquery/${path}`));
      expect(request.request.params.get('join')).toBe(type === 'HTTP_LINKED'
        ? 'instance,leftJoin(rest_session:linked_session).criteria(rest_request.id.eq(linked_session.id))'
        : `instance,leftJoin(main_session).criteria(${dataset}.${parentField}.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.${parentField}.eq(rest_session.id))${type === 'LOCAL' ? ',exception' : ''}`);
      expect(request.request.params.get('instance.namespace')).toBe('nova-dev');
      expect(request.request.params.get(`${dataset}.start.ge`)).toBe(start.toISOString());
      expect(request.request.params.get(`${dataset}.start.lt`)).toBe(end.toISOString());
      if (type === 'HTTP_LINKED') {
        expect(request.request.params.get('rest_request.linked')).toBe('true');
        expect(request.request.params.get('linked_session.id.isNull')).toBe('');
      } else {
        expect(request.request.params.get('main_session.id.isNull')).toBe('');
        expect(request.request.params.get('rest_session.id.isNull')).toBe('');
      }
      expect(request.request.params.get('limit')).toBe('21');
      expect(request.request.params.get('offset')).toBe('20');
      expect(request.request.params.get('instance.app_name')).toBe('app');
      expect(request.request.params.get('order')).toBe(type === 'EVENT' ? `${dataset}.start.desc,${dataset}.type.asc` : `${dataset}.start.desc,${dataset}.id.asc`);
      expect(request.request.params.get('select')).toContain(`${dataset}.${parentField}:parent`);
      if (type === 'EVENT') {
        expect(request.request.params.get('select')).not.toContain('session_event.thread:threadName');
      } else {
        expect(request.request.params.get('select')).toContain(`${dataset}.thread:threadName`);
      }
      if (type === 'HTTP') expect(request.request.params.get('select')).toContain('rest_request.path:path,rest_request.query:query,rest_request.method:method');
      if (type === 'JDBC') expect(request.request.params.get('select')).toContain('database_request.db:database');
      if (type === 'LOCAL') expect(request.request.params.get('select')).toContain('exception.err_type:errType,exception.err_msg:errMsg');
      if (type === 'EVENT') expect(request.request.params.get('select')).toContain('session_event.type:eventType,session_event.value:value,session_event.scope:scope');
      if (type === 'HTTP_LINKED') expect(request.request.params.get('select')).toContain('rest_request.linked:linked');
      const rows = [{id: 'request-id', start: 1796083200000}];
      request.flush(rows);
      expect(actualRequests).toEqual(rows);

    });

    it('recherche les sessions REST liées dont la requête correspondante est absente', () => {
      const start = new Date('2026-12-01T00:00:00.000Z');
      const end = new Date('2026-12-02T00:00:00.000Z');
      service.getMissingSessionSummary('REST_SESSION_LINKED', 'nova-dev', start, end).subscribe();
      service.getMissingSessionApplications('REST_SESSION_LINKED', 'nova-dev', start, end).subscribe();
      service.getMissingSessionRequests('REST_SESSION_LINKED', 'nova-dev', start, end, 20, 21, 'app').subscribe();

      const requests = http.match(req => req.url.endsWith('/jquery/session/rest'));
      expect(requests.length).toBe(3);
      for (const {request} of requests) {
        expect(request.params.get('join')).toBe('instance,leftJoin(rest_request:linked_request).criteria(rest_session.id.eq(linked_request.id))');
        expect(request.params.get('rest_session.linked')).toBe('true');
        expect(request.params.get('linked_request.id.isNull')).toBe('');
        expect(request.params.get('instance.namespace')).toBe('nova-dev');
        expect(request.params.get('rest_session.start.ge')).toBe(start.toISOString());
        expect(request.params.get('rest_session.start.lt')).toBe(end.toISOString());
        expect(request.params.has('main_session.id.isNull')).toBeFalse();
      }
      expect(requests[0].request.params.get('select')).toBe('count:count,rest_session.start.min:firstSeen,rest_session.start.max:lastSeen');
      expect(requests[1].request.params.get('select')).toBe('instance.app_name:appName,count:count,rest_session.start.min:firstSeen,rest_session.start.max:lastSeen');
      expect(requests[2].request.params.get('select')).toContain('rest_session.id:id');
      expect(requests[2].request.params.get('select')).toContain('rest_session.path:path');
      expect(requests[2].request.params.get('select')).toContain('rest_session.thread:threadName');
      expect(requests[2].request.params.get('select')).not.toContain('rest_session.parent');
      expect(requests[2].request.params.get('instance.app_name')).toBe('app');
      expect(requests[2].request.params.get('offset')).toBe('20');
      expect(requests[2].request.params.get('limit')).toBe('21');
      requests.forEach(request => request.flush([]));
    });
  });
});
