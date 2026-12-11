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
  });
});
