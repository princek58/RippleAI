from django.http import HttpResponse
from .models import Post

def home_view(request):
    return HttpResponse("ok")
