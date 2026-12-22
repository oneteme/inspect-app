import {Component, ElementRef, EventEmitter, Input, Output, QueryList, ViewChildren} from "@angular/core";

export interface TabData {
  label: string;
  icon: string;
  svgIcon?: string;
  imgIcon?: string;
  count: number;
  visible: boolean;
  type: string;
  hasError: boolean;
  errorCount: number;
  /** `type` de l'entrée parente, pour une sous-entrée affichée sous elle. */
  parent?: string;
}

@Component({
  selector: 'app-vertical-tabs',
  templateUrl: './vertical-tabs.component.html',
  styleUrls: ['./vertical-tabs.component.scss']
})
export class VerticalTabsComponent {
  @Input() tabs: TabData[] = [];
  @Input() selectedIndex: number = 0;
  @Output() selectedIndexChange = new EventEmitter<number>();

  collapsed = false;

  @ViewChildren('tabEl') private tabElements: QueryList<ElementRef<HTMLButtonElement>>;

  select(index: number) {
    this.selectedIndex = index;
    this.selectedIndexChange.emit(index);
  }

  onTabClick(index: number) {
    const tab = this.tabs[index];
    if (!this.isGroup(tab)) {
      this.select(index);
      return;
    }
    this.collapsed = false;
    if (this.hasSelectedChild(tab.type)) {
      return;
    }
    const firstChild = this.tabs.findIndex(t => t.parent === tab.type && t.visible);
    if (firstChild >= 0) {
      this.select(firstChild);
    }
  }

  isGroup(tab: TabData): boolean {
    return this.tabs.some(t => t.parent === tab.type);
  }

  hasSelectedChild(parentType: string): boolean {
    return this.tabs[this.selectedIndex]?.parent === parentType;
  }

  isGroupOpen(parentType: string): boolean {
    return this.hasSelectedChild(parentType);
  }

  isShown(tab: TabData): boolean {
    return tab.visible && (!tab.parent || (!this.collapsed && this.isGroupOpen(tab.parent)));
  }

  errorText(tab: TabData): string {
    return tab.errorCount + (tab.errorCount > 1 ? ' erreurs' : ' erreur');
  }

  toggleCollapsed() {
    this.collapsed = !this.collapsed;
  }

  onKeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const visibleIndexes = this.tabs
      .map((tab, index) => (this.isShown(tab) && !this.isGroup(tab) ? index : -1))
      .filter(index => index >= 0);
    if (visibleIndexes.length === 0) {
      return;
    }

    const position = Math.max(visibleIndexes.indexOf(this.selectedIndex), 0);
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        next = visibleIndexes[(position + 1) % visibleIndexes.length];
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        next = visibleIndexes[(position - 1 + visibleIndexes.length) % visibleIndexes.length];
        break;
      case 'Home':
        next = visibleIndexes[0];
        break;
      case 'End':
        next = visibleIndexes[visibleIndexes.length - 1];
        break;
      default:
        return;
    }

    event.preventDefault();
    this.select(next);
    this.tabElements.get(next)?.nativeElement.focus();
  }
}
