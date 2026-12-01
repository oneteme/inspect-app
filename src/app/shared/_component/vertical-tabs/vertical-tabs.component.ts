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

  isGroup(tab: TabData): boolean {
    return this.tabs.some(t => t.parent === tab.type);
  }

  isGroupOpen(parentType: string): boolean {
    const selected = this.tabs[this.selectedIndex];
    return selected?.type === parentType || selected?.parent === parentType;
  }

  isShown(tab: TabData): boolean {
    return tab.visible && (!tab.parent || this.isGroupOpen(tab.parent));
  }

  errorText(tab: TabData): string {
    return tab.errorCount + (tab.errorCount > 1 ? ' erreurs' : ' erreur');
  }

  toggleCollapsed() {
    this.collapsed = !this.collapsed;
  }

  onKeydown(event: KeyboardEvent) {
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
