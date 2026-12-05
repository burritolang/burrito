from stdlib.dispatch import resolve
from stdlib.dispatch import OverloadDispatchError
from diagnostics.errors import OverloadResolutionError
from runtime.values import prepare_arguments

class OverloadGroup:
    def __init__(self, name, functions):
        self.name = name
        self.functions = functions

    def invoke(self, arguments, manager):
        try:
            function = resolve(self.functions, *arguments)
        except OverloadDispatchError as error:
            manager.raise_error(OverloadResolutionError, error.reason)

        prepared = prepare_arguments(function, arguments)
        return function(*prepared)