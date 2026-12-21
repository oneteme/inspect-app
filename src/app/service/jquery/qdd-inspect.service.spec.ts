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

  const cases: {type: QddRequestType; path: string; dataset: string}[] = [
    {type: 'JDBC', path: 'database', dataset: 'database_request'},
    {type: 'HTTP', path: 'rest', dataset: 'rest_request'},
    {type: 'FTP', path: 'ftp', dataset: 'ftp_request'},
    {type: 'LDAP', path: 'ldap', dataset: 'ldap_request'},
    {type: 'SMTP', path: 'smtp', dataset: 'smtp_request'}
  ];

  cases.forEach(({type, path, dataset}) => {
    it(`compte les requêtes ${type} sans session par jour`, () => {
      const start = new Date('2026-12-31T00:00:00.000Z');
      const end = new Date('2027-01-02T00:00:00.000Z');
      let result: unknown;
      service.getMissingSessions(type, 'jarvis-rec', start, end).subscribe(rows => result = rows);

      const request = http.expectOne(req => req.url.endsWith(`/jquery/request/${path}`));
      expect(request.request.params.get('join')).toBe(
        `instance,leftJoin(main_session).criteria(${dataset}.parent.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.parent.eq(rest_session.id))`
      );
      expect(request.request.params.get('main_session.id.isNull')).toBe('');
      expect(request.request.params.get('rest_session.id.isNull')).toBe('');
      expect(request.request.params.get('instance.namespace')).toBe('jarvis-rec');
      expect(request.request.params.get(`${dataset}.start.ge`)).toBe(start.toISOString());
      expect(request.request.params.get(`${dataset}.start.lt`)).toBe(end.toISOString());
      expect(request.request.params.get('select')).toBe(`${dataset}.start.year:year,${dataset}.start.monthDay:day,count:count`);
      request.flush([
        {year: 2026, day: new Date(2026, 11, 31).getTime(), count: 2},
        {year: 2027, day: new Date(2027, 0, 1).getTime(), count: 1}
      ]);
      expect(result).toEqual([{date: '12-31', count: 2}, {date: '01-01', count: 1}]);
    });

    it(`récupère la synthèse et la répartition ${type} avec les mêmes filtres`, () => {
      const start = new Date('2026-12-01T00:00:00.000Z');
      const end = new Date('2026-12-02T00:00:00.000Z');
      const summary = [{count: 2, firstSeen: 1796083200000, lastSeen: 1796086800000}];
      const applications = [{appName: 'app', ...summary[0]}];
      let actualSummary: unknown;
      let actualApplications: unknown;
      service.getMissingSessionSummary(type, 'nova-dev', start, end).subscribe(rows => actualSummary = rows);
      service.getMissingSessionApplications(type, 'nova-dev', start, end).subscribe(rows => actualApplications = rows);

      const requests = http.match(req => req.url.endsWith(`/jquery/request/${path}`));
      expect(requests.length).toBe(2);
      for (const request of requests) {
        expect(request.request.params.get('join')).toBe(
          `instance,leftJoin(main_session).criteria(${dataset}.parent.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.parent.eq(rest_session.id))`
        );
        expect(request.request.params.get('instance.namespace')).toBe('nova-dev');
        expect(request.request.params.get(`${dataset}.start.ge`)).toBe(start.toISOString());
        expect(request.request.params.get(`${dataset}.start.lt`)).toBe(end.toISOString());
        expect(request.request.params.get('main_session.id.isNull')).toBe('');
        expect(request.request.params.get('rest_session.id.isNull')).toBe('');
      }
      expect(requests[0].request.params.get('select')).toBe(`count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`);
      expect(requests[1].request.params.get('select')).toBe(`instance.app_name:appName,count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`);
      expect(requests[1].request.params.get('order')).toBe('count.desc');
      requests[0].flush(summary);
      requests[1].flush(applications);
      expect(actualSummary).toEqual(summary);
      expect(actualApplications).toEqual(applications);
    });

    it(`récupère les requêtes ${type} paginées et leurs stages`, () => {
      const start = new Date('2026-12-01T00:00:00.000Z');
      const end = new Date('2026-12-02T00:00:00.000Z');
      let actualRequests: unknown;
      let actualStages: unknown;
      service.getMissingSessionRequests(type, 'nova-dev', start, end, 20, 21).subscribe(rows => actualRequests = rows);
      service.getRequestStages(type, 'request-id').subscribe(rows => actualStages = rows);

      const request = http.expectOne(req => req.url.endsWith(`/jquery/request/${path}`));
      expect(request.request.params.get('join')).toBe(
        `instance,leftJoin(main_session).criteria(${dataset}.parent.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.parent.eq(rest_session.id))`
      );
      expect(request.request.params.get('instance.namespace')).toBe('nova-dev');
      expect(request.request.params.get(`${dataset}.start.ge`)).toBe(start.toISOString());
      expect(request.request.params.get(`${dataset}.start.lt`)).toBe(end.toISOString());
      expect(request.request.params.get('main_session.id.isNull')).toBe('');
      expect(request.request.params.get('rest_session.id.isNull')).toBe('');
      expect(request.request.params.get('limit')).toBe('21');
      expect(request.request.params.get('offset')).toBe('20');
      expect(request.request.params.get('order')).toBe(`${dataset}.start.desc,${dataset}.id.asc`);
      expect(request.request.params.get('select')).toContain(`${dataset}.parent:parent`);
      if (type === 'HTTP') expect(request.request.params.get('select')).toContain('rest_request.path:path,rest_request.query:query,rest_request.method:method');
      if (type === 'JDBC') expect(request.request.params.get('select')).toContain('database_request.db:database');
      const rows = [{id: 'request-id', start: 1796083200000}];
      request.flush(rows);
      expect(actualRequests).toEqual(rows);

      const stage = http.expectOne(req => req.url.endsWith(`/jquery/request/${path}/stage`));
      expect(stage.request.params.get('parent.eq')).toBe('request-id');
      expect(stage.request.params.get('join')).toBe('exception');
      expect(stage.request.params.get('select')).toContain('exception.stacktrace:stacktrace,exception.cause:cause');
      const stages = [{name: 'execute', order: 0, start: 1796083200000, errType: 'Error'}];
      stage.flush(stages);
      expect(actualStages).toEqual(stages);
    });
  });
});
