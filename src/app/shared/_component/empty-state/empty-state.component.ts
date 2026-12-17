import {Component, Input} from '@angular/core';

@Component({
  selector: 'app-empty-state',
  templateUrl: './empty-state.component.html',
  styleUrls: ['./empty-state.component.scss']
})
export class EmptyStateComponent {
  @Input() icon: string = 'search_off';
  @Input() loading: boolean = false;
  @Input() title: string = 'Aucun détail disponible';
  @Input() subtitle: string = "L'élément demandé est introuvable ou n'existe plus.";
  /** Hauteur du conteneur : à réduire quand la page affiche un panneau de filtres au-dessus. */
  @Input() height: string = 'calc(100vh - 56px - 14px)';
}

