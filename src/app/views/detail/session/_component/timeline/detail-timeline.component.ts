import {DatePipe} from "@angular/common";
import {Component, inject, Input, OnChanges, SimpleChanges} from "@angular/core";
import {DataGroup, DataItem, Timeline, TimelineOptions} from "vis-timeline";
import {DurationPipe} from "../../../../../shared/pipe/duration.pipe";
import {EVENT_USER} from "../../../../constants";
import {MainSessionView, RestSessionView} from "../../../../../model/request.model";
import {InstanceEnvironment} from "../../../../../model/trace.model";
import {EnvRouter} from "../../../../../service/router.service";

type TimelineGroupBy = 'threadName' | 'nodeName' | 'typeTimeline';

let options: any = {
    clickToUse: true,
    selectable : false,
    cluster: {
        clusterCriteria : (firstItem: any, secondItem: any) => {
            if(firstItem.id.toString().includes("_log") && secondItem.id.toString().includes("_log")){
                return true;
            }
            return false;
        },
    },
    tooltip: {
        followMouse: true,
    },
    margin: {
        item: {
            horizontal: -1
        }
    },
    order: (a, b) => {
        return b.start - a.start // inverser l'ordre
    }
}

@Component({
    selector: 'detail-timeline',
    templateUrl: './detail-timeline.component.html',
    styleUrls: ['./detail-timeline.component.scss']
})
export class DetailTimelineComponent implements OnChanges {

    private readonly durationPipe = new DurationPipe();
    private readonly _router: EnvRouter = inject(EnvRouter);
    private readonly pipe = new DatePipe('fr-FR');
    maptype : {
        [key: string]: (c:any,i:number)=> DataItem
    } = {
        'session-stage': (c:any,i:number) => this.mapSessionStage(c,i),
        'rest'         : (c:any,i:number) => this.mapOb(c,i, (o: any) => ({
            content:  o.host || 'N/A',
            title: o.path,
        })),
        'ftp'          : (c:any,i:number) => this.mapOb(c,i, (o: any) => ({
            content:  o.host || 'N/A',
            title: o.command,
        })),
        'smtp'         : (c:any,i:number) => this.mapOb(c,i, (o: any) => ({
            content:  o.host || 'N/A',
            title: o.command,
        })),
        'ldap'         : (c:any,i:number) => this.mapOb(c,i, (o: any) => ({
            content:  o.host || 'N/A',
            title: o.command,
        })),
        'jdbc'         : (c:any,i:number) => this.mapOb(c,i, (o: any) => ({

            content: o.schema || 'N/A',
            title: o.command,
        })),
        'event'        : (c:any,i:number) => this.mapEvent(c,i),
        'local'        : (c:any,i:number) =>this.mapOb(c,i, (o: any) => ({

            content: o.name || 'N/A',
            title: o.type,
        })),
        'log'          : (c:any,i:number) => this.mapLog(c,i)
    }
    options: TimelineOptions;
    dataItems: DataItem[];
    dataGroups: DataGroup[];

    dataArray: any[] = [];
    isWebApp: boolean = false;
    timelineStart: number;
    timelineEnd: number;

    private visTimeline: Timeline | null = null;
    groupBy: TimelineGroupBy = 'threadName';
    readonly groupingOptions: { value: TimelineGroupBy, label: string, icon: string }[] = [
        {value: 'threadName', label: 'Thread', icon: 'call_split'},
        {value: 'nodeName', label: 'Serveur', icon: 'dns'},
        {value: 'typeTimeline', label: 'Type', icon: 'category'}
    ];
    activeFilters = new Set<string>(['rest', 'ftp', 'smtp', 'ldap', 'jdbc', 'local', 'event']);
    searchTerm = '';

    isFilterActive(type: string): boolean {
        return this.activeFilters.has(type);
    }

    changeGroupBy(groupBy: TimelineGroupBy): void {
        this.groupBy = groupBy;
        const groups = this.buildDataGroups();
        const items = this.computeDataItems();

        if (this.visTimeline) {
            this.visTimeline.setGroups(groups);
            this.visTimeline.setItems(items);
        } else {
            this.dataGroups = groups;
            this.dataItems = items;
        }
    }

    toggleFilter(type: string): void {
        if (this.activeFilters.has(type)) {
            this.activeFilters.delete(type);
        } else {
            this.activeFilters.add(type);
        }
        const items = this.computeDataItems();
        if (this.visTimeline) {
            this.visTimeline.setItems(items);
        } else {
            this.dataItems = items;
        }
    }

    updateSearchTerm(searchTerm: string): void {
        this.searchTerm = searchTerm;
        const items = this.computeDataItems();
        if (this.visTimeline) {
            this.visTimeline.setItems(items);
        } else {
            this.dataItems = items;
        }
    }

    clearSearch(): void {
        this.updateSearchTerm('');
    }

    private getFilteredArray(): any[] {
        const alwaysVisible = ['session-stage', 'log'];
        return this.dataArray.filter(c =>
            (alwaysVisible.includes(c.typeTimeline) || this.activeFilters.has(c.typeTimeline))
            && this.matchesSearch(c)
        );
    }

    private matchesSearch(item: any): boolean {
        const term = this.searchTerm.trim().toLowerCase();
        if (!term) {
            return true;
        }

        const searchableValues = [
            item.id,
            item.name,
            item.value,
            item.type,
            item.typeTimeline,
            item.threadName,
            item.scope,
            item.thread,
            item.nodeName,
            item.location,
            item.host,
            item.protocol,
            item.scheme,
            item.path,
            item.method,
            item.command,
            item.schema,
            item.productName,
            item.level,
            item.message
        ];

        return searchableValues.some(value =>
            value != null && String(value).toLowerCase().includes(term)
        );
    }

    private computeDataItems(): DataItem[] {
        const filtered = this.getFilteredArray();
        if (this.dataArray.length > 50) {
            return this.getDataForRange(filtered, this.timelineStart / 1000, this.timelineEnd / 1000)
                .map((c: any, i: number) => this.maptype[c.typeTimeline](c, i));
        }
        return filtered.map((c: any, i: number) => this.maptype[c.typeTimeline](c, i));
    }

    private buildDataGroups(): DataGroup[] {
        if (this.isWebApp && this.groupBy === 'threadName') {
            return [{id: 0, content: this.instance.re}];
        }
        const groupIds = [...new Set(
            this.dataArray
                .filter(c => c.typeTimeline !== 'session-stage' && c.typeTimeline !== 'log')
                .map(c => this.getGroupId(c))
        )];

        return groupIds.map(id => ({
            id,
            content: this.getGroupLabel(id)
        }));
    }

    private getGroupId(item: any): string | number {
        if (this.isWebApp && this.groupBy === 'threadName') {
            return 0;
        }

        switch (this.groupBy) {
            case 'nodeName':
                return item.nodeName || item.location || item.host || '?';
            case 'typeTimeline':
                return item.typeTimeline || '?';
            case 'threadName':
            default:
                return item.threadName || this.request.threadName || '?';
        }
    }

    private getGroupLabel(id: string | number): string {
        if (id === 0 && this.isWebApp && this.groupBy === 'threadName') {
            return this.instance.re;
        }

        if (this.groupBy === 'typeTimeline') {
            return String(id).toUpperCase();
        }

        return String(id);
    }

    @Input() instance: InstanceEnvironment;
    @Input() request: MainSessionView | RestSessionView;

    ngOnChanges(changes: SimpleChanges): void {
        if(changes.instance || changes.request){
            if(this.instance && this.request){
                this.timelineStart = this.request.start * 1000; // -1ms to avoid the first item being out of the range
                this.timelineEnd = this.request.end ? this.request.end * 1000 : this.timelineStart + 3600000;
                let padding = (Math.ceil((this.timelineEnd - this.timelineStart) * 0.01))
                this.dataArray = [].concat(
                    (this.request.sessionEvents ?? []).map(r => ({...r, start: r.instant, name: r.value, nodeName: r.location, threadName: r.scope, typeTimeline: 'event'})),
                    (this.request.restRequests ?? []).map(r => ({...r, typeTimeline: 'rest'})),
                    (this.request.ftpRequests ?? []).map(r => ({...r, typeTimeline: 'ftp'})),
                    (this.request.mailRequests ?? []).map(r => ({...r, typeTimeline: 'smtp'})),
                    (this.request.ldapRequests ?? []).map(r => ({...r, typeTimeline: 'ldap'})),
                    (this.request.databaseRequests ?? []).map(r => ({...r, typeTimeline: 'jdbc'})),
                    (this.request.localRequests ?? []).map(r => ({...r, typeTimeline: 'local'})),
                    (this.request.httpSessionStages ?? []).map(r => ({...r, typeTimeline: 'session-stage'})));
                this.sortInnerArrayByDate(this.dataArray);
                this.isWebApp = this.request['type'] === "VIEW";
                console.log(this.dataArray)
                this.dataGroups = this.buildDataGroups();
                if(this.dataArray.length > 50 ){
                    this.timelineEnd = (this.dataArray[51].start || this.dataArray[51].instant) * 1000;
                }
                this.dataItems = this.computeDataItems();
                this.options = {
                    ...options,
                    start: this.timelineStart - padding,
                    end: this.timelineEnd + padding
                };
            }
        }
    }

    sortInnerArrayByDate(innerArray: any[]): any[] {
        return innerArray.sort((a, b) => {
            if (a.start > b.start)
                return 1;

            if (a.start < b.start)
                return -1;

            if (a.threadName && b.threadName)
                return a.threadName.localeCompare(b.threadName)

        });
    }

    getErrorClassName(o: any): string{
            if(o.status >= 500) return "error"
            if(o.status >= 400 && o.status < 500) return "client-error"
            if(o.status >= 200 && o.status < 400) return ""
        return "unreachable";
    }

    getDataForRange(arr: any[], start: number, end: number){
        return arr.filter(c=>(c.start>=start && c.end <=end)
            || (c.start <start && c.end >= start  && c.end <=end)
            || (c.start>= start && c.start <= end && c.end > end)
            || (c.start< start && c.end > end)
            || (c.instant>= start && c.instant <= end))
    }

    mapEvent(c:any, id:number) : DataItem{

        const label = EVENT_USER[c.type]?.label ?? c.type;
        const suffix = c.scope ? `, scope: ${c.scope}` : '';
        const text = c.name ? `${label}:"${c.name}"${suffix}` : `${label}${suffix}`;
       let o = {
            id: c.id ?`${c.id}_${c.typeTimeline}_${id}`: id,
            group: this.getGroupId(c),
            content: this.buildActionContent(c),
            start: c.start * 1000,
            end: c.start * 1000,
            title: `${this.pipe.transform(new Date(c.start * 1000), 'HH:mm:ss.SSS')}</span><br>
                     <h4>${text}</h4>`,
           className: c.typeTimeline + ' level-icon',
           type: 'point'
       }
       id++;
       // @ts-ignore
        return o;
    }

    mapOb(c:any, id:number, callback: (o: DataItem) => any) : DataItem{
        console.log(c)
        let o = {
            id: c.id ?`${c.id}_${c.typeTimeline}_${id}`: id,
            group: this.getGroupId(c),
            content: callback(c).content,
            start: c.start * 1000,
            end: c.end ? c.end * 1000 : new Date().getTime(),
            title: `${this.pipe.transform(new Date(c.start * 1000), 'HH:mm:ss.SSS')} - ${c.end ? this.pipe.transform(new Date(c.end * 1000), 'HH:mm:ss.SSS'):"En cours..."}</span> ${c.end ? `(${this.durationPipe.transform({start: c.start, end: c.end})})`:""}<br>
                    <h4>${callback(c).title}</h4>`,
            className: c.typeTimeline,
            type: ''
        }
        o.type = o.end == o.start ? 'point' : 'range';
        if (!o.end) {
            o.className += ' in-progress';
        }
        if (o.end > this.timelineEnd) {
            this.timelineEnd = o.end;
        }
        if(o.type == 'range'){
            o.className += ` ${this.getErrorClassName(c)}`;
        }
        id++;
        return o;
    }


    private readonly LEVEL_ICONS: {[k: string]: {icon: string, color: string}} = {
        warn:  {icon: 'error',  color: '#9a5b00'},
        error: {icon: 'cancel', color: '#b42318'},
        info:  {icon: 'info',   color: '#1769aa'}
    };
    getEventIcon(type: string): string {
        switch (type) {
            case 'Initialisation':
            case 'DOMContentLoaded':
                return 'language';
            case 'click':
            case 'Click':
                return 'ads_click';
            case 'dblclick':
            case 'Dblclick':
                return 'mouse';
            case 'scroll':
            case 'Scroll':
                return 'swap_vert';
            case 'resize':
            case 'Resize':
                return 'open_in_full';
            case 'zoom':
                return 'zoom_in';
            case 'DOC_HIDDEN':
            case 'Tab-blur':
                return 'visibility_off';
            case 'DOC_VISIBLE':
            case 'Tab-focus':
                return 'visibility';
            case 'Change':
                return 'edit';
            case 'info':
            case 'INFO':
                return 'info';
            case 'warn':
            case 'WARN':
                return 'error';
            case 'error':
            case 'ERROR':
                return 'cancel';
            default:
                return 'radio_button_checked';
        }
    }


    buildActionContent(c: any): HTMLElement {
        const conf = this.LEVEL_ICONS[(c.type ?? '').toLowerCase()];
        const icon = document.createElement('span');

        icon.textContent = this.getEventIcon(c.type ?? '');
        icon.style.display = 'inline-flex';
        icon.style.alignItems = 'center';
        icon.style.fontFamily = "'Material Symbols Outlined'";
        icon.style.fontVariationSettings = "'FILL' 1, 'wght' 600";
        icon.style.fontSize = '20px';
        icon.style.lineHeight = '1';
        icon.style.color = conf?.color ?? '#1769aa';

        return icon;
    }

    mapLog(le: any, id: number): DataItem {
        const el = document.createElement('span');
        el.innerHTML = `<span class="material-icons ${le.level.toLowerCase()}" >${le.level.toLowerCase()}</span>`
        return {
            id: le.id ?`${le.id}_${le.typeTimeline}` : `${id}_log`,
            group: this.getGroupId(le),
            content: el as unknown as any,
            start: le.instant * 1000,
            title: `${this.pipe.transform(new Date(le.instant * 1000), 'HH:mm:ss.SSS')}</span><br><h4>${le.message || ''}</h4>`,
            className: `log-${le.level.toLowerCase()}`,
        }
    }

    mapSessionStage(le: any, id: number): DataItem {
        return {
          id:  le.id ? `${le.id}_${le.typeTimeline}` : id,
          content: "",
          start: le.start * 1000,
          end: le.end * 1000,
          className: `stage-${le.name.toLowerCase() ==="process"? "process":"other-process"}`,//
          type: "background"
      }
    }


    onTimelineCreate(timeline: Timeline) {
        this.visTimeline = timeline;
        if(this.dataItems.length > 50 ) {
            timeline.on('rangechanged', (props)=>{
                timeline.setItems(this.getDataForRange(this.getFilteredArray(), props.start.getTime() / 1000, props.end.getTime() / 1000).map((c: any, i: number) =>this.maptype[c.typeTimeline](c, i)));
            });

        }

        if (this.timelineEnd != this.request.end * 1000) {
            timeline.addCustomTime(this.request.end * 1000, "async");
        }
    }

    onItemCLicked(event: any) {
        if(event.item){
            let id = event.item.split('_')[0];
            let request_type = event.item.split('_')[1];
            if(request_type !== "log"){
                this._router.open(`#/request/${request_type}/${id}`)
            }
        }
    }
}
