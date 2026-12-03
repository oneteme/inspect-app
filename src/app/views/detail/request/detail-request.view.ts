import {Component, OnInit, ViewContainerRef} from "@angular/core";
import {ActivatedRoute} from "@angular/router";
import {DetailComponentResolverService} from "./detail-component-resolver.service";

@Component({
  template: '<ng-container #container></ng-container>'
})
export class DetailRequestView implements OnInit {
  constructor(
    private readonly route: ActivatedRoute,
    private readonly componentResolver: DetailComponentResolverService,
    private readonly viewContainerRef: ViewContainerRef
  ) {}

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const type = params.get('type');
      if (type) {
        const componentType = this.componentResolver.resolveComponent(type);
        this.loadComponent(componentType);
      }
    });
  }

  private loadComponent(componentType: any): void {
    this.viewContainerRef.clear();
    this.viewContainerRef.createComponent(componentType);
  }
}
