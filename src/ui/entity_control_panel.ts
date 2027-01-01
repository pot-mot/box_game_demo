import type {PanelContext} from '../entity/common/ui'
import {pushEscapeHandler} from './escape_stack.ts'

let container: HTMLElement | undefined
let currentPanel: PanelContext | undefined
let unregisterEscape: (() => void) | undefined

const clearEscape = (): void => {
    unregisterEscape?.()
    unregisterEscape = undefined
}

const getContainer = (): HTMLElement => {
    if (!container) {
        container = document.createElement('div')
        container.id = 'entity-control-panel'
        container.addEventListener('dc-panel-close', () => {
            if (currentPanel !== undefined) {
                focusPanel(undefined)
            }
        })
        document.body.appendChild(container)
    }
    return container
}

export const focusPanel = (panel: PanelContext | undefined): void => {
    clearEscape()
    if (currentPanel) {
        currentPanel.destroy()
    }
    currentPanel = panel
    const c = getContainer()
    c.innerHTML = ''
    if (panel) {
        c.style.removeProperty('display')
        panel.render(c)
        unregisterEscape = pushEscapeHandler(() => {
            if (currentPanel !== undefined) focusPanel(undefined)
        })
    } else {
        c.style.display = 'none'
    }
}

export const getCurrentPanel = (): PanelContext | undefined => currentPanel
