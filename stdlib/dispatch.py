import inspect
from runtime.values import ShallowCopy

class OverloadDispatchError(Exception):
    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason

def overload(**constraints):
    def decorator(function):
        signatures = inspect.signature(function).parameters

        normalized_constraints = {}
        for name, accepted in constraints.items():
            if name not in signatures:
                raise ValueError(
                    f"Unknown dispatch parameter '{name}' in function '{function.__name__}'"
                )
            if isinstance(accepted, type):
                accepted = (accepted,)
            elif (
                    isinstance(accepted, list)
                    and accepted
                    and all(isinstance(item, type) for item in accepted)
            ):
                accepted = tuple(accepted)
            else:
                raise TypeError(
                    f"Dispatch constraint for '{name}' must be a type or a nonempty list of types"
                )
            normalized_constraints[name] = accepted

        function.__dispatch__ = normalized_constraints
        return function

    return decorator

def match(function, *args, **kwargs):
    signature = inspect.signature(function)
    try:
        bound = signature.bind(*args, **kwargs)
    except TypeError:
        return False
    bound.apply_defaults()
    constraints = function.__dispatch__

    for constraint_name, constraint_types in constraints.items():
        value = bound.arguments[constraint_name]
        if type(value) is ShallowCopy:
            value = value.value
        if type(value) not in constraint_types:
            return False
    return True

def resolve(functions, *args, **kwargs):
    results = []
    for function in functions:
        if match(function, *args, **kwargs):
            results.append(function)

    if len(results) == 0:
        raise OverloadDispatchError("no_match")
    if len(results) == 1:
        return results[0]
    else:
        raise OverloadDispatchError("ambiguous")